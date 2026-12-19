const clearStoredCredentials = jest.fn();
let mockLoginToken = 'token';

jest.mock('./sdk/ddpSdk', () => ({ clearStoredCredentials }));
jest.mock('./sdk/storage', () => ({
	STORAGE_KEYS: { USER_ID: 'Meteor.userId', LOGIN_TOKEN: 'Meteor.loginToken' },
	getStoredItem: (key: string) => (key === 'Meteor.loginToken' ? mockLoginToken : 'user-id'),
}));
jest.mock('./2fa/process2faReturn', () => ({ invokeTwoFactorModal: jest.fn() }));
jest.mock('./baseURI', () => ({ baseURI: 'http://localhost:3000/' }));

// jsdom has no fetch Response; this covers what the REST client reads from one.
class FakeResponse {
	readonly ok: boolean;

	constructor(
		private readonly body: unknown,
		readonly status: number,
		readonly headers: Pick<Headers, 'get'> = { get: () => null },
	) {
		this.ok = status >= 200 && status < 300;
	}

	async json() {
		return this.body;
	}

	clone() {
		return this;
	}
}

(globalThis as any).Response = FakeResponse;

const respond = (status: number, body: unknown) => {
	globalThis.fetch = jest.fn(async () => new FakeResponse(body, status) as unknown as Response);
};

const sessionRejected = {
	success: false,
	error: 'You must be logged in to do this.',
	status: 'error',
	message: 'You must be logged in to do this.',
};

describe('APIClient', () => {
	let APIClient: typeof import('./RestApiClient').APIClient;

	beforeAll(async () => {
		({ APIClient } = await import('./RestApiClient'));
	});

	beforeEach(() => {
		clearStoredCredentials.mockClear();
		mockLoginToken = 'token';
	});

	describe('rate-limited profile sync', () => {
		const limited = { success: false, error: 'too many requests' };
		const serverTime = Date.UTC(2026, 0, 1);
		const headers: Record<string, string> = {
			'Date': new Date(serverTime).toUTCString(),
			'X-RateLimit-Reset': String(serverTime + 5000),
		};
		const refusal = new FakeResponse(limited, 429, { get: (name) => headers[name] ?? null }) as unknown as Response;

		beforeEach(() => {
			jest.useFakeTimers({ now: serverTime + 60_000 });
			globalThis.fetch = jest.fn().mockResolvedValue(refusal);
		});

		afterEach(() => {
			jest.useRealTimers();
		});

		it('waits for the server window even when the local clock is ahead', async () => {
			const profile = { _id: 'user-id', username: 'alice' };
			jest
				.mocked(fetch)
				.mockResolvedValueOnce(refusal)
				.mockResolvedValueOnce(new FakeResponse(profile, 200) as unknown as Response);
			const result = APIClient.get('/v1/me');
			await jest.advanceTimersByTimeAsync(5000);
			expect(fetch).toHaveBeenCalledTimes(1);
			await jest.advanceTimersByTimeAsync(1000);
			await expect(result).resolves.toEqual(profile);
			expect(fetch).toHaveBeenCalledTimes(2);
		});

		it.each(['', 'replacement'])('does not retry after logout or a token change (%s)', async (token) => {
			const result = APIClient.get('/v1/me');
			await jest.advanceTimersByTimeAsync(1000);
			mockLoginToken = token;
			await Promise.all([expect(result).rejects.toEqual(limited), jest.advanceTimersByTimeAsync(6000)]);
			expect(fetch).toHaveBeenCalledTimes(1);
		});

		it('propagates a second refusal and leaves other requests alone', async () => {
			const result = APIClient.get('/v1/me');
			await Promise.all([expect(result).rejects.toEqual(limited), jest.advanceTimersByTimeAsync(12_000)]);
			expect(fetch).toHaveBeenCalledTimes(2);
			await expect(APIClient.get('/v1/users.info', { userId: 'other' })).rejects.toEqual(limited);
			expect(fetch).toHaveBeenCalledTimes(3);
		});
	});

	it('ends the session when a mutation is rejected for its token', async () => {
		respond(401, sessionRejected);
		await expect(APIClient.post('/v1/rooms.hide' as any, { roomId: 'room' } as any)).rejects.toMatchObject({
			error: sessionRejected.error,
		});
		expect(clearStoredCredentials).toHaveBeenCalledTimes(1);
	});

	it('ends the session when an endpoint answers the rejection in `message` only', async () => {
		respond(401, { status: 'error', message: sessionRejected.message });
		await expect(APIClient.post('/v1/rooms.hide' as any, { roomId: 'room' } as any)).rejects.toMatchObject({
			message: sessionRejected.message,
		});
		expect(clearStoredCredentials).toHaveBeenCalledTimes(1);
	});

	it('keeps the session of a re-login that happened while the mutation was in flight', async () => {
		globalThis.fetch = jest.fn(async () => {
			mockLoginToken = 'new-token';
			return new FakeResponse(sessionRejected, 401) as unknown as Response;
		});
		await expect(APIClient.post('/v1/rooms.hide' as any, { roomId: 'room' } as any)).rejects.toMatchObject({
			error: sessionRejected.error,
		});
		expect(clearStoredCredentials).not.toHaveBeenCalled();
	});

	it('keeps the session when an endpoint answers 401 for its own reason', async () => {
		respond(401, { success: false, error: 'unauthorized' });
		await expect(APIClient.post('/v1/rooms.hide' as any, { roomId: 'room' } as any)).rejects.toMatchObject({ error: 'unauthorized' });
		expect(clearStoredCredentials).not.toHaveBeenCalled();
	});

	it('keeps the session when a read is rejected', async () => {
		respond(401, sessionRejected);
		await expect(APIClient.get('/v1/custom-sounds.list' as any)).rejects.toMatchObject({ error: sessionRejected.error });
		expect(clearStoredCredentials).not.toHaveBeenCalled();
	});

	it('keeps the session on a forbidden answer', async () => {
		respond(403, { success: false, error: 'error-not-allowed' });
		await expect(APIClient.post('/v1/rooms.hide' as any, { roomId: 'room' } as any)).rejects.toMatchObject({ error: 'error-not-allowed' });
		expect(clearStoredCredentials).not.toHaveBeenCalled();
	});
});
