import { CloudOfflineLicenseError } from '../../../lib/errors/CloudOfflineLicenseError';
import { License } from '../../community';

/**
 * Guard for interactive cloud flows (registration, OAuth, billing). Background
 * jobs should instead skip silently by checking {@link License.hasOfflineLicense}.
 */
export function assertNotOfflineLicense(): void {
	if (License.hasOfflineLicense()) {
		throw new CloudOfflineLicenseError('Cloud connectivity is disabled by the offline license applied to this workspace');
	}
}
