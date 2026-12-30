const calls = 'API_Enable_Rate_Limiter_Limit_Calls_Default';
const interval = 'API_Enable_Rate_Limiter_Limit_Time_Default';
const mockSettings = new Map<string, number>();
const mockWatchers = new Map<string, (value: number) => void>();
const mockAddRule = jest.fn();

jest.mock('meteor/meteor', () => ({ Meteor: {} }), { virtual: true });
jest.mock('../lib/http/httpServer', () => ({ httpApp: jest.requireActual('@rocket.chat/http-router').createRootApp() }));
jest.mock('meteor/rate-limit', () => ({ RateLimiter: jest.fn(() => ({ addRule: mockAddRule })) }), { virtual: true });
jest.mock('meteor/accounts-base', () => ({ Accounts: { _accountData: {} } }), { virtual: true });
jest.mock('meteor/ddp', () => ({ DDP: {} }), { virtual: true });
jest.mock('meteor/ddp-common', () => ({ DDPCommon: {} }), { virtual: true });
jest.mock('meteor/facts-base', () => ({ Facts: { incrementServerFact: () => undefined } }), { virtual: true });
jest.mock('meteor/email', () => ({ Email: {} }), { virtual: true });
jest.mock('../../rocketchat.info', () => ({ Info: { version: '0.0.0' } }));
jest.mock('../settings', () => ({
	settings: {
		get: (id: string) => mockSettings.get(id),
		watch: (id: string, callback: (value: number) => void) => mockWatchers.set(id, callback),
		watchMultiple: jest.fn(),
		watchByRegex: jest.fn(),
		getByRegexp: jest.fn(() => []),
	},
}));

const { API } = jest.requireActual<typeof import('./api')>('./api');

it('registers default and custom rules on first boot and updates only the defaults', () => {
	const logout = API.v1.getFullRouteName('logout', 'get');
	expect(mockAddRule).toHaveBeenCalledWith(expect.objectContaining({ route: logout }), 10, 60000);
	mockSettings.set(calls, 10);
	mockSettings.set(interval, 60000);

	const custom = API.v1.getFullRouteName('custom', 'post');
	API.v1.registerRateLimiterForRoute({
		route: 'custom',
		methods: ['post'],
		rateLimiterOptions: { numRequestsAllowed: 2, intervalTimeInMS: 1000 },
	});
	expect(mockAddRule).toHaveBeenCalledWith(expect.objectContaining({ route: custom }), 2, 1000);

	for (const [setting, value] of [
		[calls, 100],
		[interval, 30000],
	] as const) {
		mockAddRule.mockClear();
		mockSettings.set(setting, value);
		mockWatchers.get(setting)?.(value);

		for (const api of [API.v1, API.experimental]) {
			for (const method of ['get', 'post']) {
				const route = api.getFullRouteName('logout', method);
				expect(mockAddRule).toHaveBeenCalledWith(expect.objectContaining({ route }), 100, mockSettings.get(interval));
			}
		}
		expect(mockAddRule).not.toHaveBeenCalledWith(expect.objectContaining({ route: custom }), expect.anything(), expect.anything());

		mockAddRule.mockClear();
		mockWatchers.get(setting)?.(value);
		expect(mockAddRule).not.toHaveBeenCalled();
	}
});
