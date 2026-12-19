const mockSubscribe = jest.fn();
const mockOnCollection = jest.fn();
const mockOnLogout = jest.fn();

jest.mock('./RestApiClient', () => ({ APIClient: {} }));
jest.mock('../meteor/connection', () => ({ callMethod: jest.fn() }));
jest.mock('./sdk/ddpSdk', () => ({
	ensureConnectedAndAuthenticated: jest.fn().mockResolvedValue(undefined),
	getDdpSdk: () => ({
		client: { subscribe: mockSubscribe, onCollection: mockOnCollection },
		account: { onLogout: mockOnLogout },
	}),
}));

const limited = { error: 'too-many-requests', details: { timeToReset: 48_807 } };

const subscription = () => {
	const ready = Promise.withResolvers<void>();
	const onStop = jest.fn();
	const stop = jest.fn();
	mockSubscribe.mockReturnValueOnce({ onStop, stop, ready: () => ready.promise });
	return { ready, onStop, stop };
};

describe('DDP stream recovery', () => {
	let sdk: typeof import('./SDKClient').sdk;

	beforeEach(() => {
		jest.useFakeTimers();
		jest.resetAllMocks();
		mockOnCollection.mockReturnValue(jest.fn());
		jest.isolateModules(() => {
			({ sdk } = jest.requireActual<typeof import('./SDKClient')>('./SDKClient'));
		});
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('keeps both consumers waiting for one userData subscription across the cooldown', async () => {
		const first = subscription();
		const next = subscription();
		const listener = jest.fn();
		const a = sdk.stream('notify-user', ['u/userData'], listener);
		const b = sdk.stream('notify-user', ['u/userData'], jest.fn());
		const ready = Promise.all([a.ready(), b.ready()]);
		await jest.advanceTimersByTimeAsync(0);
		first.onStop.mock.calls[0][0](limited);
		first.ready.reject(limited);
		await jest.advanceTimersByTimeAsync(48_807);
		expect(mockSubscribe).toHaveBeenCalledTimes(1);
		expect(a.isReady).toBe(false);
		await jest.advanceTimersByTimeAsync(100);
		expect(mockSubscribe).toHaveBeenCalledTimes(2);
		expect(mockSubscribe.mock.calls[1]).toEqual(mockSubscribe.mock.calls[0]);
		next.ready.resolve();
		await ready;
		expect(a.isReady).toBe(true);
		expect(mockOnCollection).toHaveBeenCalledTimes(1);
		mockOnCollection.mock.calls[0][1]({
			msg: 'changed',
			collection: 'stream-notify-user',
			fields: { eventName: 'u/userData', args: [{}] },
		});
		expect(listener).toHaveBeenCalledTimes(1);
		a.stop();
		expect(next.stop).not.toHaveBeenCalled();
		b.stop();
		expect(next.stop).toHaveBeenCalledTimes(1);
	});

	it('resumes a previously ready stream rejected on reconnect and stops on a permanent error', async () => {
		const first = subscription();
		const next = subscription();
		const stream = sdk.stream('notify-user', ['u/userData'], jest.fn());
		const stopped = jest.fn();
		stream.onStop(stopped);
		first.ready.resolve();
		await stream.ready();
		first.onStop.mock.calls[0][0](limited);
		expect(stream.isReady).toBe(false);
		expect(stopped).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(49_000);
		next.ready.resolve();
		await stream.ready();
		const denied = { error: 'not-allowed' };
		next.onStop.mock.calls[0][0](denied);
		expect(stopped).toHaveBeenCalledWith(denied);
		await jest.advanceTimersByTimeAsync(60_000);
		expect(mockSubscribe).toHaveBeenCalledTimes(2);
	});

	it.each(['stop', 'logout'])('cancels the scheduled retry on %s', async (action) => {
		const first = subscription();
		const stream = sdk.stream('notify-user', ['u/userData'], jest.fn());
		await jest.advanceTimersByTimeAsync(0);
		first.ready.reject(limited);
		await jest.advanceTimersByTimeAsync(0);
		if (action === 'stop') stream.stop();
		else mockOnLogout.mock.calls[0][0]();
		await jest.advanceTimersByTimeAsync(60_000);
		expect(mockSubscribe).toHaveBeenCalledTimes(1);
	});

	it.each([{ error: 'not-allowed' }, { ...limited, details: { timeToReset: -1 } }])('rejects without retrying %j', async (error) => {
		const first = subscription();
		const stream = sdk.stream('notify-user', ['u/userData'], jest.fn());
		const result = stream.ready();
		first.ready.reject(error);
		await expect(result).rejects.toBe(error);
		await jest.advanceTimersByTimeAsync(60_000);
		expect(mockSubscribe).toHaveBeenCalledTimes(1);
	});
});
