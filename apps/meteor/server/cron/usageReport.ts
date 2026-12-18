import { cronJobs } from '@rocket.chat/cron';
import type { Logger } from '@rocket.chat/logger';

import { sendUsageReport } from '../lib/statistics/functions/sendUsageReport';

export const shouldReportStatistics = () => process.env.RC_DISABLE_STATISTICS_REPORTING?.toLowerCase() !== 'true';

export async function usageReportCron(logger: Logger): Promise<void> {
	// The actual send suppression happens inside `sendUsageReport`, but since this
	// is the entry point, we log a warning here when reporting is disabled.
	if (!shouldReportStatistics()) {
		logger.warn(
			'Statistics reporting disabled via environment variable (RC_DISABLE_STATISTICS_REPORTING). This may impact product improvements.',
		);
	}

	await sendUsageReport(logger);

	const name = 'Generate and save statistics';
	const now = new Date();

	return cronJobs.add(name, `12 ${now.getHours()} * * *`, async () => {
		await sendUsageReport(logger);
	});
}
