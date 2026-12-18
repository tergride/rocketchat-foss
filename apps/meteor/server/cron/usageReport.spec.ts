import { shouldReportStatistics } from './usageReport';

jest.mock('@rocket.chat/cron', () => ({ cronJobs: { add: jest.fn() } }));
jest.mock('../lib/statistics/functions/sendUsageReport', () => ({ sendUsageReport: jest.fn() }));

describe('shouldReportStatistics', () => {
	const original = process.env.RC_DISABLE_STATISTICS_REPORTING;

	afterEach(() => {
		if (original === undefined) {
			delete process.env.RC_DISABLE_STATISTICS_REPORTING;
		} else {
			process.env.RC_DISABLE_STATISTICS_REPORTING = original;
		}
	});

	it.each(['true', 'TRUE'])('disables reporting for %s', (value) => {
		process.env.RC_DISABLE_STATISTICS_REPORTING = value;
		expect(shouldReportStatistics()).toBe(false);
	});

	it('keeps the upstream default when no override is set', () => {
		delete process.env.RC_DISABLE_STATISTICS_REPORTING;
		expect(shouldReportStatistics()).toBe(true);
	});
});
