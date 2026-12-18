import { ClientSafeError } from '@rocket.chat/core-services';
import type { IMessage, IRoom } from '@rocket.chat/core-typings';
import { Messages } from '@rocket.chat/models';
import type { Filter, FindOptions } from 'mongodb';

import { canAccessRoomIdAsync } from '../lib/authorization/canAccessRoom';
import { getChannelHistory } from '../meteor-methods/messages/getChannelHistory';

type CursorPaginationType = 'UPDATED' | 'DELETED';

export function extractTimestampFromCursor(cursor: string): Date {
	const timestamp = cursor.split(':', 1)[0];
	const date = new Date(Number(timestamp));
	if (!/^-?\d+$/.test(timestamp) || Number.isNaN(date.getTime()) || cursor === `${timestamp}:`) {
		throw new ClientSafeError('error-invalid-params', 'Invalid Date', { method: 'messages/get' });
	}
	return date;
}

export function mountCursorQuery({
	next,
	previous,
	count,
	type = 'UPDATED',
}: {
	next?: string;
	previous?: string;
	count: number;
	type?: CursorPaginationType;
}): {
	query: Filter<IMessage>;
	options: FindOptions<IMessage>;
} {
	const field = type === 'UPDATED' ? '_updatedAt' : '_deletedAt';
	const direction = previous ? -1 : 1;
	const options: FindOptions<IMessage> = {
		sort: { [field]: direction, _id: direction },
		...(next || previous ? { limit: count + 1 } : {}),
	};
	const cursor = next || previous;
	const date = cursor ? extractTimestampFromCursor(cursor) : new Date(0);
	const range = { [field]: previous ? { $lt: date } : { $gt: date } };
	if (!cursor?.includes(':')) {
		return { query: range, options };
	}

	const id = cursor.slice(cursor.indexOf(':') + 1);
	return { query: { $or: [range, { [field]: date, _id: previous ? { $lt: id } : { $gt: id } }] }, options };
}

type CursorMessage = Pick<IMessage, '_id' | '_updatedAt'> & { _deletedAt?: Date };

export function mountCursorFromMessage(message: CursorMessage, type: CursorPaginationType, adjacent?: CursorMessage | string): string {
	const field = type === 'UPDATED' ? '_updatedAt' : '_deletedAt';
	const timestamp = message[field]?.getTime();
	if (timestamp === undefined) {
		throw new ClientSafeError('error-cursor-not-found', 'Cursor not found', { method: 'messages/get' });
	}

	// Keep numeric cursors unless the page boundary splits a millisecond, including on the way back.
	const tied = typeof adjacent === 'string' ? adjacent.startsWith(`${timestamp}:`) : adjacent?.[field]?.getTime() === timestamp;
	return tied ? `${timestamp}:${message._id}` : String(timestamp);
}

export function mountNextCursor(
	messages: IMessage[],
	count: number,
	type: CursorPaginationType,
	next?: string,
	previous?: string,
): string | null {
	if (messages.length === 0) {
		return null;
	}

	if (previous) {
		return mountCursorFromMessage(messages[0], type, previous);
	}

	if (messages.length <= count && next) {
		return null;
	}

	if (messages.length > count && next) {
		return mountCursorFromMessage(messages[count - 1], type, messages[count]);
	}

	return mountCursorFromMessage(messages[messages.length - 1], type);
}

export function mountPreviousCursor(
	messages: IMessage[],
	count: number,
	type: CursorPaginationType,
	next?: string,
	previous?: string,
): string | null {
	if (messages.length === 0) {
		return null;
	}

	if (next) {
		return mountCursorFromMessage(messages[0], type, next);
	}

	if (messages.length <= count && previous) {
		return null;
	}

	if (messages.length > count && previous) {
		return mountCursorFromMessage(messages[count - 1], type, messages[count]);
	}

	return mountCursorFromMessage(messages[0], type);
}

export async function handleWithoutPagination(rid: IRoom['_id'], lastUpdate: Date, fromTs?: Date) {
	const options: FindOptions<IMessage> = { sort: { ts: -1 } };

	const [updatedMessages, deletedMessages] = await Promise.all([
		Messages.findForUpdates(rid, { updatedAt: { $gt: lastUpdate }, minTs: fromTs }, options).toArray(),
		Messages.trashFindDeletedAfter(
			lastUpdate,
			{ rid, ...(fromTs && { ts: { $gte: fromTs } }) },
			{ projection: { _id: 1, _deletedAt: 1 }, ...options },
		).toArray(),
	]);

	return {
		updated: updatedMessages,
		deleted: deletedMessages,
	};
}

export async function handleCursorPagination(
	type: CursorPaginationType,
	rid: IRoom['_id'],
	count: number,
	next?: string,
	previous?: string,
): Promise<{
	updated: IMessage[];
	deleted: IMessage[];
	cursor?: {
		next: string | null;
		previous: string | null;
	};
}> {
	if (!Number.isSafeInteger(count) || count < 1) {
		throw new ClientSafeError('error-invalid-params', 'Invalid message count', { method: 'messages/get' });
	}
	const { query, options } = mountCursorQuery({ next, previous, count, type });

	const records =
		type === 'UPDATED'
			? Messages.find({ rid, _hidden: { $ne: true }, ...query }, options)
			: Messages.trashFind({ rid, ...query }, { projection: { _id: 1, _deletedAt: 1 }, ...options });
	if (!records) {
		throw new Error('Message trash is unavailable');
	}
	const response = await records.toArray();

	const cursor = {
		next: mountNextCursor(response, count, type, next, previous),
		previous: mountPreviousCursor(response, count, type, next, previous),
	};

	if (response.length > count) {
		response.pop();
	}

	return {
		updated: type === 'UPDATED' ? response : [],
		deleted: type === 'DELETED' ? response : [],
		cursor,
	};
}

export const getMessageHistory = async (
	rid: IRoom['_id'],
	fromId: string,
	{
		lastUpdate,
		fromTs,
		latestDate = new Date(),
		oldestDate,
		inclusive = false,
		count = 20,
		unreads = false,
		next,
		previous,
		type,
	}: {
		lastUpdate?: Date;
		fromTs?: Date;
		latestDate?: Date;
		oldestDate?: Date;
		inclusive?: boolean;
		count?: number;
		unreads?: boolean;
		next?: string;
		previous?: string;
		type?: CursorPaginationType;
	},
): Promise<
	| {
			updated: IMessage[];
			deleted: IMessage[];
			cursor?: {
				next: string | null;
				previous: string | null;
			};
	  }
	| false
	| IMessage[]
	| { messages: IMessage[]; firstUnread?: any; unreadNotLoaded?: number }
> => {
	if (!(await canAccessRoomIdAsync(rid, fromId))) {
		throw new ClientSafeError('error-not-allowed', 'Not allowed', { method: 'messages/get' });
	}

	if (type && !['UPDATED', 'DELETED'].includes(type)) {
		throw new ClientSafeError('error-type-param-not-supported', 'The "type" parameter must be either "UPDATED" or "DELETED"');
	}

	if ((next || previous) && !type) {
		throw new ClientSafeError(
			'error-type-param-required',
			'The "type" parameter is required when using the "next" or "previous" parameters',
		);
	}

	if (next && previous) {
		throw new ClientSafeError('error-cursor-conflict', 'You cannot provide both "next" and "previous" parameters');
	}

	if ((next || previous) && lastUpdate) {
		throw new ClientSafeError(
			'error-cursor-and-lastUpdate-conflict',
			'The attributes "next", "previous" and "lastUpdate" cannot be used together',
		);
	}

	// `fromTs` only bounds the query on the `lastUpdate` path; neither cursor pagination nor the channel
	// history fallback honors it, so accepting it there would silently widen the result set.
	if (fromTs && !lastUpdate) {
		throw new ClientSafeError('error-fromTs-requires-lastUpdate', 'The "fromTs" parameter can only be used together with "lastUpdate"');
	}

	const hasCursorPagination = !!((next || previous) && count !== null && type);

	if (!hasCursorPagination && !lastUpdate) {
		return getChannelHistory({ rid, fromUserId: fromId, latest: latestDate, oldest: oldestDate, inclusive, count, unreads });
	}

	if (lastUpdate) {
		return handleWithoutPagination(rid, lastUpdate, fromTs);
	}

	if (!type) {
		throw new ClientSafeError('error-param-required', 'The "type" or "lastUpdate" parameters must be provided');
	}

	return handleCursorPagination(type, rid, count, next, previous);
};
