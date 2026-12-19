import { UserStatus } from '@rocket.chat/core-typings';

import { Presence } from './presence';

const mockOnStop = jest.fn();
const mockSubscribe = jest.fn((..._args: unknown[]) => ({ onStop: mockOnStop }));

jest.mock('meteor/meteor', () => ({
	DDPCommon: {
		parseDDP: jest.fn((msg: string) => JSON.parse(msg)),
		stringifyDDP: jest.fn((msg: unknown) => JSON.stringify(msg)),
	},
}));

jest.mock('../meteor/connection', () => ({
	subscribeRaw: (...args: unknown[]) => mockSubscribe(...args),
}));

const mockGet = jest.fn();

jest.mock('../../client/lib/SDKClient', () => ({
	sdk: {
		rest: {
			get: (...args: unknown[]) => mockGet(...args),
		},
	},
}));

describe('Presence fallback status', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.useFakeTimers();
		Presence.store.clear();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('should use DISABLED as fallback when status is set to disabled', async () => {
		mockGet.mockResolvedValue({ users: [] });
		Presence.setStatus('disabled');

		Presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);

		expect(Presence.store.get('user1')?.status).toBe(UserStatus.DISABLED);
	});

	it('should use OFFLINE as fallback when status is set to enabled', async () => {
		mockGet.mockResolvedValue({ users: [] });
		Presence.setStatus('enabled');

		Presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);

		expect(Presence.store.get('user1')?.status).toBe(UserStatus.OFFLINE);
	});
});

describe('Presence resync', () => {
	let presence: typeof Presence;

	const respondWith = (statuses: Record<string, UserStatus>) =>
		mockGet.mockImplementation(async (_path: string, { ids }: { ids: string[] }) => ({
			users: ids.filter((_id) => statuses[_id]).map((_id) => ({ _id, status: statuses[_id] })),
		}));

	beforeEach(() => {
		jest.clearAllMocks();
		jest.useFakeTimers();
		jest.isolateModules(() => {
			({ Presence: presence } = jest.requireActual<typeof import('./presence')>('./presence'));
		});
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('refreshes displayed users when broadcasting is disabled and enabled again', async () => {
		const handler = jest.fn();
		respondWith({ user1: UserStatus.ONLINE });
		presence.listen('user1', handler);
		await jest.advanceTimersByTimeAsync(500);

		respondWith({});
		presence.setStatus('disabled');
		await jest.advanceTimersByTimeAsync(500);
		expect(handler).toHaveBeenLastCalledWith({ _id: 'user1', status: UserStatus.DISABLED });

		respondWith({ user1: UserStatus.AWAY });
		presence.setStatus('enabled');
		await jest.advanceTimersByTimeAsync(500);
		expect(handler).toHaveBeenLastCalledWith({ _id: 'user1', status: UserStatus.AWAY });
	});

	it('ignores a delayed response from before broadcast was enabled', async () => {
		const pending = Promise.withResolvers<{ users: [] }>();
		mockGet.mockReturnValueOnce(pending.promise);
		presence.setStatus('disabled');
		presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);

		respondWith({ user1: UserStatus.ONLINE });
		presence.setStatus('enabled');
		await jest.advanceTimersByTimeAsync(500);
		pending.resolve({ users: [] });
		await jest.advanceTimersByTimeAsync(0);

		expect(presence.store.get('user1')?.status).toBe(UserStatus.ONLINE);
	});

	it('should subscribe again to every displayed user and show their refetched presence', async () => {
		respondWith({ user1: UserStatus.ONLINE, user2: UserStatus.ONLINE });
		presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);
		const handler = jest.fn();
		presence.listen('user2', handler);
		await jest.advanceTimersByTimeAsync(500);
		mockSubscribe.mockClear();

		respondWith({ user1: UserStatus.ONLINE, user2: UserStatus.AWAY });
		presence.resync();
		await jest.advanceTimersByTimeAsync(500);

		expect(mockSubscribe).toHaveBeenCalledTimes(1);
		expect(mockSubscribe).toHaveBeenCalledWith('stream-user-presence', '', { added: expect.arrayContaining(['user1', 'user2']) });
		expect(handler).toHaveBeenLastCalledWith({ _id: 'user2', status: UserStatus.AWAY });
	});

	it('keeps the subscription when a user reappears before the removal batch is sent', async () => {
		respondWith({ user1: UserStatus.ONLINE });
		const handler = jest.fn();
		presence.listen('user1', handler);
		await jest.advanceTimersByTimeAsync(500);
		presence.stop('user1', handler);
		await jest.advanceTimersByTimeAsync(5200);
		presence.listen('user1', handler);
		await jest.advanceTimersByTimeAsync(500);

		expect(mockSubscribe).toHaveBeenLastCalledWith('stream-user-presence', '', { added: ['user1'] });
	});

	it('refreshes current statuses after throttling without replaying a stale watch list', async () => {
		respondWith({ user1: UserStatus.ONLINE, user2: UserStatus.ONLINE });
		const listener = jest.fn();
		presence.listen('user1', listener);
		presence.listen('user2', jest.fn());
		await jest.advanceTimersByTimeAsync(500);
		mockOnStop.mock.calls[0][0]({ error: 'too-many-requests', details: { timeToReset: 10_000 } });
		presence.stop('user1', listener);
		presence.listen('user3', jest.fn());
		respondWith({ user2: UserStatus.AWAY, user3: UserStatus.BUSY });
		await jest.advanceTimersByTimeAsync(10_000);
		expect(mockSubscribe).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(600);
		expect(mockSubscribe).toHaveBeenCalledTimes(2);
		expect(mockSubscribe).toHaveBeenLastCalledWith('stream-user-presence', '', { added: ['user2', 'user3'], removed: ['user1'] });
		expect(presence.store.get('user2')?.status).toBe(UserStatus.AWAY);
		expect(presence.store.get('user3')?.status).toBe(UserStatus.BUSY);
		expect(presence.store.has('user1')).toBe(false);
	});

	it('does not replay a successful incremental command or an obsolete failure after resync', async () => {
		respondWith({});
		presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);
		presence.resync();
		await jest.advanceTimersByTimeAsync(500);
		mockOnStop.mock.calls[0][0]({ error: 'too-many-requests', details: { timeToReset: 2000 } });
		mockOnStop.mock.calls[1][0](new Error('Subscription stopped'));
		await jest.advanceTimersByTimeAsync(10_000);
		expect(mockSubscribe).toHaveBeenCalledTimes(2);
	});

	it('does not drop a pending subscription when a status arrives during reconnect', async () => {
		respondWith({});
		presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);
		mockSubscribe.mockClear();
		presence.resync();
		presence.notify({ _id: 'user1', status: UserStatus.ONLINE });
		await jest.advanceTimersByTimeAsync(500);

		expect(mockSubscribe).toHaveBeenCalledWith('stream-user-presence', '', { added: ['user1'] });
		expect(presence.store.get('user1')?.status).toBe(UserStatus.ONLINE);
	});

	it('does not replace a live update with an offline fallback from a delayed snapshot', async () => {
		const pending = Promise.withResolvers<{ users: [] }>();
		mockGet.mockReturnValueOnce(pending.promise);
		presence.listen('user1', jest.fn());
		await jest.advanceTimersByTimeAsync(500);
		presence.notify({ _id: 'user1', status: UserStatus.AWAY });
		pending.resolve({ users: [] });
		await jest.advanceTimersByTimeAsync(0);

		expect(presence.store.get('user1')?.status).toBe(UserStatus.AWAY);
	});

	it('flushes subscriptions while the user list keeps changing', async () => {
		respondWith({ user1: UserStatus.ONLINE });
		presence.listen('user1', jest.fn());
		for (let i = 0; i < 10; i++) {
			await jest.advanceTimersByTimeAsync(200);
			presence.listen(`other${i}`, jest.fn());
		}

		expect(presence.store.get('user1')?.status).toBe(UserStatus.ONLINE);
	});
});
