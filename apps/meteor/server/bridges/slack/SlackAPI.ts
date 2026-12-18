import { serverFetch as fetch } from '@rocket.chat/server-fetch';
import { z } from 'zod';

const channel = z.looseObject({ id: z.string(), name: z.string().optional(), is_member: z.boolean().optional() });
const metadata = z.looseObject({ next_cursor: z.string().optional() }).optional();
const channelList = z.looseObject({ channels: z.array(channel).optional(), response_metadata: metadata });
const memberPage = z.object({ ok: z.literal(true), members: z.array(z.string().min(1)), response_metadata: metadata });
const message = z.looseObject({
	ts: z.string(),
	text: z.string().optional(),
	channel: z.string().optional(),
	username: z.string().optional(),
	edited: z.looseObject({ ts: z.string() }).optional(),
	pinned_to: z.array(z.string()).optional(),
});
export type SlackMessage = z.infer<typeof message>;
const history = z.looseObject({ messages: z.array(message).optional(), has_more: z.boolean().optional() });
const pins = z.looseObject({ items: z.array(z.looseObject({ message: message.optional() })).optional() });
const result = z.looseObject({ ok: z.boolean(), ts: z.string().optional() });

export class SlackAPI {
	private readonly token: string;

	constructor(apiOrBotToken: string) {
		this.token = apiOrBotToken;
	}

	async getChannels(cursor?: string): Promise<z.infer<typeof channel>[]> {
		let channels: z.infer<typeof channel>[] = [];
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/conversations.list', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			params: {
				types: 'public_channel',
				exclude_archived: true,
				limit: 1000,
				...(cursor && { cursor }),
			},
		});
		const response = channelList.parse(await request.json());
		if (response.channels?.length) {
			channels = channels.concat(response.channels);
			if (response.response_metadata?.next_cursor) {
				const nextChannels = await this.getChannels(response.response_metadata.next_cursor);
				channels = channels.concat(nextChannels);
			}
		}

		return channels;
	}

	async getGroups(cursor?: string): Promise<z.infer<typeof channel>[]> {
		let groups: z.infer<typeof channel>[] = [];
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/conversations.list', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			params: {
				types: 'private_channel',
				exclude_archived: true,
				limit: 1000,
				...(cursor && { cursor }),
			},
		});
		const response = channelList.parse(await request.json());
		if (response.channels?.length) {
			groups = groups.concat(response.channels);
			if (response.response_metadata?.next_cursor) {
				const nextGroups = await this.getGroups(response.response_metadata.next_cursor);
				groups = groups.concat(nextGroups);
			}
		}

		return groups;
	}

	async getRoomInfo(roomId: string) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch(`https://slack.com/api/conversations.info`, {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			params: {
				channel: roomId,
				include_num_members: true,
			},
		});
		const response = z.object({ channel: channel.optional() }).parse(await request.json());
		return request.status === 200 && request.ok && response.channel;
	}

	async getMembers(channelId: string): Promise<string[]> {
		const members = new Set<string>();
		const cursors = new Set<string>();
		let currentCursor: string | undefined;
		do {
			const request = await fetch('https://slack.com/api/conversations.members', {
				// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
				ignoreSsrfValidation: true,
				headers: {
					Authorization: `Bearer ${this.token}`,
				},
				params: {
					channel: channelId,
					limit: 100,
					...(currentCursor && { cursor: currentCursor }),
				},
			});
			if (!request.ok || request.status !== 200) {
				throw new Error('Slack member list request failed');
			}
			const page = memberPage.safeParse(await request.json());
			if (!page.success) {
				throw new Error('Invalid Slack member list response');
			}
			for (const id of page.data.members) {
				members.add(id);
			}
			currentCursor = page.data.response_metadata?.next_cursor;
			if (currentCursor) {
				if (cursors.has(currentCursor)) {
					throw new Error('Slack returned a repeated member list cursor');
				}
				cursors.add(currentCursor);
			}
		} while (currentCursor);
		return [...members];
	}

	async react(data: Record<string, unknown>) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/reactions.add', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			method: 'POST',
			params: data,
		});
		const response = result.parse(await request.json());
		return request.status === 200 && request.ok && response.ok;
	}

	async removeReaction(data: Record<string, unknown>) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/reactions.remove', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			method: 'POST',
			params: data,
		});
		const response = result.parse(await request.json());
		return request.status === 200 && request.ok && response.ok;
	}

	async removeMessage(data: Record<string, unknown>) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/chat.delete', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			method: 'POST',
			params: data,
		});
		const response = result.parse(await request.json());
		return request.status === 200 && request.ok && response.ok;
	}

	async sendMessage(data: Record<string, unknown>) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/chat.postMessage', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			method: 'POST',
			params: data,
		});
		return result.parse(await request.json());
	}

	async updateMessage(data: Record<string, unknown>) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/chat.update', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			method: 'POST',
			params: data,
		});
		const response = result.parse(await request.json());
		return request.status === 200 && request.ok && response.ok;
	}

	async getHistory(options: Record<string, unknown>) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch(`https://slack.com/api/conversations.history`, {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			params: options,
		});
		return history.parse(await request.json());
	}

	async getPins(channelId: string) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/pins.list', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			params: {
				channel: channelId,
			},
		});
		const response = pins.parse(await request.json());
		return request.status === 200 && request.ok && response.items;
	}

	async getUser(userId: string) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/users.info', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${this.token}`,
			},
			params: {
				user: userId,
			},
		});
		const response = z.object({ user: z.looseObject({ id: z.string(), name: z.string() }).optional() }).parse(await request.json());
		return request.status === 200 && request.ok && response.user;
	}

	static async verifyToken(token: string) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/auth.test', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${token}`,
			},
			method: 'POST',
		});
		const response = result.parse(await request.json());
		return request.status === 200 && request.ok && response.ok;
	}

	static async verifyAppCredentials({ botToken, appToken }: { botToken: string; appToken: string }) {
		// SECURITY: the URL is a default hardcoded value or an envvar/setting set by an admin. It's safe to disable this check.
		const request = await fetch('https://slack.com/api/apps.connections.open', {
			ignoreSsrfValidation: true,
			headers: {
				Authorization: `Bearer ${appToken}`,
			},
			method: 'POST',
		});
		const response = result.parse(await request.json());
		const isAppTokenOk = request.status === 200 && request.ok && response.ok;
		const isBotTokenOk = await this.verifyToken(botToken);
		return isAppTokenOk && isBotTokenOk;
	}
}
