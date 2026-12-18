import { LivechatRooms, Messages } from '@rocket.chat/models';

import { readAnalyticsRows } from './readAnalyticsRows';
import { settings } from '../../../settings';

type Params = {
	start: Date;
	end: Date;
	options?: any;
	departmentId?: string;
};

export const findAllRoomsAsync = async ({ start, end, answered, departmentId, options = {} }: Params & { answered?: boolean }) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		LivechatRooms.findAllRooms({
			start,
			answered,
			end,
			departmentId,
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<Record<string, unknown>>(
			LivechatRooms.findAllRooms({
				start,
				answered,
				end,
				departmentId,
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};

export const findAllAverageOfChatDurationTimeAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		LivechatRooms.findAllAverageOfChatDurationTime({
			start,
			end,
			departmentId,
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<{ averageChatDurationTimeInSeconds: number }>(
			LivechatRooms.findAllAverageOfChatDurationTime({
				start,
				end,
				departmentId,
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};

export const findAllAverageServiceTimeAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		LivechatRooms.findAllAverageOfServiceTime({
			start,
			end,
			departmentId,
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<{ averageServiceTimeInSeconds: number }>(
			LivechatRooms.findAllAverageOfServiceTime({
				start,
				end,
				departmentId,
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};

export const findAllServiceTimeAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		LivechatRooms.findAllServiceTime({
			start,
			end,
			departmentId,
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<Record<string, unknown>>(
			LivechatRooms.findAllServiceTime({
				start,
				end,
				departmentId,
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};

export const findAllAverageWaitingTimeAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		LivechatRooms.findAllAverageWaitingTime({
			start,
			end,
			departmentId,
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<{ averageWaitingTimeInSeconds: number }>(
			LivechatRooms.findAllAverageWaitingTime({
				start,
				end,
				departmentId,
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};

export const findAllNumberOfTransferredRoomsAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await Messages.findAllNumberOfTransferredRooms({
		start,
		end,
		departmentId,
		onlyCount: true,
	}).toArray();
	return {
		departments: await Messages.findAllNumberOfTransferredRooms({
			start,
			end,
			departmentId,
			options,
		}).toArray(),
		total: total.length ? total[0].total : 0,
	};
};

export const findAllNumberOfAbandonedRoomsAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		await LivechatRooms.findAllNumberOfAbandonedRooms({
			start,
			end,
			departmentId,
			inactivityTimeout: settings.get('Livechat_visitor_inactivity_timeout'),
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<{ abandonedRooms: number }>(
			await LivechatRooms.findAllNumberOfAbandonedRooms({
				start,
				end,
				departmentId,
				inactivityTimeout: settings.get('Livechat_visitor_inactivity_timeout'),
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};

export const findPercentageOfAbandonedRoomsAsync = async ({ start, end, departmentId, options = {} }: Params) => {
	if (!start || !end) {
		throw new Error('"start" and "end" must be provided');
	}
	const total = await readAnalyticsRows<{ total: number }>(
		await LivechatRooms.findPercentageOfAbandonedRooms({
			start,
			end,
			departmentId,
			inactivityTimeout: settings.get('Livechat_visitor_inactivity_timeout'),
			onlyCount: true,
		}),
	);
	return {
		departments: await readAnalyticsRows<{ percentageOfAbandonedChats: number }>(
			await LivechatRooms.findPercentageOfAbandonedRooms({
				start,
				end,
				departmentId,
				inactivityTimeout: settings.get('Livechat_visitor_inactivity_timeout'),
				options,
			}),
		),
		total: total.length ? total[0].total : 0,
	};
};
