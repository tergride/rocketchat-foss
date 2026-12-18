import type { IPresence } from '@rocket.chat/core-services';
import { Settings } from '@rocket.chat/models';

import { SystemLogger } from '../lib/logger/system';
import { notifyOnSettingChanged } from '../lib/notifyListener';
import { settings } from '../settings';

const settingId = 'Troubleshoot_Disable_Presence_Broadcast';

export const watchPresenceBroadcast = async (presence: Pick<IPresence, 'toggleBroadcast'>) => {
	const sync = async (notifyClients: boolean) => {
		const disabled = settings.get<boolean>(settingId);
		presence.toggleBroadcast(!disabled);

		// Public settings are also read directly from MongoDB by REST and DDP clients.
		const updated = await Settings.findOneAndUpdate(
			{ _id: 'Presence_broadcast_disabled', value: { $ne: disabled } },
			{ $set: { value: disabled } },
			{ returnDocument: 'after' },
		);
		if (updated) {
			settings.set(updated);
			if (notifyClients) {
				await notifyOnSettingChanged(updated);
			}
		}
	};

	// The initial reconciliation runs before the event broker and clients are connected.
	await sync(false);
	let pending = Promise.resolve();
	return settings.change(settingId, () => {
		pending = pending
			.then(() => sync(true))
			.catch((err) => {
				SystemLogger.error({ msg: 'Failed to synchronize presence broadcast status', err });
			});
	});
};
