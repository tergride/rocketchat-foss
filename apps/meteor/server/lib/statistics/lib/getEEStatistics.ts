import { Analytics } from '@rocket.chat/core-services';
import type { IStats } from '@rocket.chat/core-typings';

import { License } from '../../../community';

export async function getStatistics(): Promise<IStats['enterprise']> {
	return {
		modules: License.getModules(),
		tags: License.getTags().map(({ name }) => name),
		seatRequests: await Analytics.getSeatRequestCount(),
	};
}
