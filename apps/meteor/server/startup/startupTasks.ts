import { insertInitialData } from './initialData';
import { reportServerRunning } from './serverRunning';
import { startEmailInboxes } from '../features/EmailInbox/EmailInbox';
import { createAutoTranslatePermissions } from '../lib/autotranslate/permissions';
import { startCloudWorkspaceSync } from '../lib/cloud';
import { scheduleVersionCheck } from '../lib/cloud/version-check';
import { invalidateStaleImports } from '../lib/import/startup/setImportsToInvalid';
import { loadOutgoingIntegrations } from '../lib/integrations/startup';
import { registerMarkdownRenderers } from '../lib/messaging/markdown';
import { watchPrometheusSettings } from '../lib/metrics/lib/collectMetrics';
import { Notification } from '../lib/notifications/queue/NotificationQueue';
import { setupBusinessHours } from '../lib/omnichannel/business-hour';
import { startOmnichannel } from '../lib/omnichannel/startup';
import { searchProviderService } from '../lib/search/service';
import { startSessionsMonitor } from '../lib/statistics/startup/monitor';
import { removeLegacyThemeSettings } from '../settings/theme/server';
import { ensureUploadTempDirectory } from '../ufs/ufs-server';

/**
 * Runs, one after another, the work that has to wait for the whole boot (migrations, license, apps, REST) and must be done before the server
 * accepts connections.
 */
export const runStartupTasks = async (): Promise<void> => {
	ensureUploadTempDirectory();
	await invalidateStaleImports();
	await createAutoTranslatePermissions();

	await watchPrometheusSettings();
	startSessionsMonitor();

	registerMarkdownRenderers();
	await setupBusinessHours();
	Notification.initWorker();

	startEmailInboxes();
	await insertInitialData();
	await reportServerRunning();







	await loadOutgoingIntegrations();
	await removeLegacyThemeSettings();
	await searchProviderService.start();
	await startOmnichannel();

};
