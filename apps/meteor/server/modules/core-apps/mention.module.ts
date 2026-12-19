import type { IUiKitCoreApp, UiKitCoreAppBlockActionPayload } from '@rocket.chat/core-services';
import { api, ClientSafeError } from '@rocket.chat/core-services';
import type { IUser, MessageMention } from '@rocket.chat/core-typings';
import { isBannedSubscription, isEditedMessage, isRoomFederated } from '@rocket.chat/core-typings';
import { Messages, Rooms, Subscriptions, Users } from '@rocket.chat/models';

import { canAccessRoomAsync } from '../../lib/authorization/canAccessRoom';
import { canSendMessageAsync } from '../../lib/authorization/canSendMessage';
import { hasPermissionAsync } from '../../lib/authorization/hasPermission';
import { i18n } from '../../lib/i18n';
import { sendMessage } from '../../lib/messages/sendMessage';
import { roomCoordinator } from '../../lib/rooms/roomCoordinator';
import { getWorkspaceURL } from '../../lib/utils/getURL';
import { createDirectMessage } from '../../meteor-methods/messages/createDirectMessage';
import { addUsersToRoomMethod } from '../../meteor-methods/rooms/addUsersToRoom';

const selectedMentions = (value: unknown, original: MessageMention[]) => {
	if (typeof value !== 'string') {
		throw new ClientSafeError('error-invalid-params');
	}

	let selected: unknown;
	try {
		selected = JSON.parse(value);
	} catch {
		throw new ClientSafeError('error-invalid-params');
	}
	if (!Array.isArray(selected) || !selected.length || selected.length > original.length) {
		throw new ClientSafeError('error-invalid-params');
	}

	// The modal may select a subset. Only the stored message can identify its recipients.
	const available = new Map(original.map((mention) => [mention._id, mention]));
	return selected.map((item: unknown) => {
		if (!item || typeof item !== 'object' || !('_id' in item) || typeof item._id !== 'string' || !('username' in item)) {
			throw new ClientSafeError('error-invalid-params');
		}
		const mention = available.get(item._id);
		if (!mention?.username || mention.username !== item.username || mention.type === 'team' || ['all', 'here'].includes(mention._id)) {
			throw new ClientSafeError('error-not-allowed');
		}
		available.delete(item._id);
		return { ...mention, username: mention.username };
	});
};

const getMentionSource = async (blockId: string, rid: string, user: IUser) => {
	const message = await Messages.findOneById(blockId);
	if (
		!message ||
		message.rid !== rid ||
		message.u._id !== user._id ||
		!message.mentions?.length ||
		isEditedMessage(message) ||
		message.t === 'rm'
	) {
		throw new ClientSafeError('error-not-allowed');
	}

	const [room, sub] = await Promise.all([Rooms.findOneById(rid), Subscriptions.findOneByRoomIdAndUserId(rid, user._id)]);
	if (
		!sub ||
		isBannedSubscription(sub) ||
		!room ||
		(room.t !== 'p' && room.t !== 'c') ||
		room.archived ||
		isRoomFederated(room) ||
		!(await canAccessRoomAsync(room, user))
	) {
		throw new ClientSafeError('error-not-allowed');
	}

	return { message, sub, original: message.mentions };
};

export class MentionModule implements IUiKitCoreApp {
	appId = 'mention-core';

	async blockAction(payload: UiKitCoreAppBlockActionPayload): Promise<undefined> {
		const {
			actionId,
			user,
			room: rid,
			payload: { blockId, value },
		} = payload;
		if (!user?.username || !rid || !payload.message || !['dismiss', 'add-users', 'share-message'].includes(actionId)) {
			throw new ClientSafeError('error-invalid-params');
		}

		const { message, sub, original } = await getMentionSource(blockId, rid, user);
		const mentions = selectedMentions(value, original);
		const ids = mentions.map(({ _id }) => _id);
		const [members, recipients] = await Promise.all([
			Subscriptions.findByRoomIdAndUserIds(rid, ids, { projection: { _id: 1 } }).toArray(),
			Users.findByIds(ids, { projection: { username: 1, active: 1 } }).toArray(),
		]);
		const active = new Map(recipients.filter(({ active }) => active).map(({ _id, username }) => [_id, username]));
		if (members.length || mentions.some(({ _id, username }) => active.get(_id) !== username)) {
			throw new ClientSafeError('error-not-allowed');
		}

		const usernames = mentions.map(({ username }) => username);
		if (actionId === 'add-users') {
			await addUsersToRoomMethod(user._id, { rid, users: usernames }, user);
		}

		if (actionId === 'share-message') {
			if (!(await hasPermissionAsync(user._id, 'create-d'))) {
				throw new ClientSafeError('error-not-allowed');
			}

			const roomPath = roomCoordinator.getRouteLink(sub.t, { rid, name: sub.name });
			if (!roomPath) {
				throw new ClientSafeError('error-invalid-room');
			}

			const messageText = i18n.t('Youre_not_a_part_of__channel__and_I_mentioned_you_there', {
				channel: `#${sub.name}`,
				lng: user.language,
			});
			const link = new URL(getWorkspaceURL(roomPath));
			link.searchParams.set('msg', message._id);

			// A user ID must never fall back to a public channel with the same name.
			for (const { _id, username } of mentions) {
				const direct = await createDirectMessage([username], user._id);
				const target = await canSendMessageAsync(direct.rid, user);
				if (target.t !== 'd' || target.uids?.length !== 2 || !target.uids.includes(_id) || !target.uids.includes(user._id)) {
					throw new ClientSafeError('error-invalid-room');
				}
				if (!(await sendMessage(user, { msg: `[ ](${link.toString()})\n${messageText}`, parseUrls: false }, target))) {
					throw new ClientSafeError('error-message-not-sent');
				}
			}
		}

		const label =
			actionId === 'share-message'
				? 'You_mentioned___mentions__but_theyre_not_in_this_room_You_let_them_know_via_dm'
				: 'You_mentioned___mentions__but_theyre_not_in_this_room';
		await api.broadcast('notify.ephemeralMessage', user._id, rid, {
			msg: i18n.t(label, { mentions: `@${usernames.join(', @')}`, lng: user.language }),
			tmid: message.tmid,
			_id: payload.message,
			mentions,
		});
		return undefined;
	}
}
