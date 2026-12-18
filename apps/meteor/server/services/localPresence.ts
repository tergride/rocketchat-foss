import { api, ServiceClassInternal, type IPresence } from '@rocket.chat/core-services';
import { UserStatus, type IUser } from '@rocket.chat/core-typings';
import { trackPresence } from '@rocket.chat/ddp-server';
import { Users } from '@rocket.chat/models';

import { SystemLogger } from '../lib/logger/system';
import { lifecycle } from '../lib/realtime/sessions';
import { watchPresenceBroadcast } from '../startup/presenceTroubleshoot';

const getConnectionStatus = (sockets?: Map<string, UserStatus>) => {
	if (!sockets?.size) return UserStatus.OFFLINE;
	return [...sockets.values()].includes(UserStatus.ONLINE) ? UserStatus.ONLINE : UserStatus.AWAY;
};

const getPreviousState = (
	current: Pick<IUser, 'previousState' | 'statusExpiresAt' | 'statusDefault' | 'statusText' | 'statusSource'>,
): NonNullable<IUser['previousState']> =>
	current.previousState ?? {
		statusDefault: current.statusExpiresAt ? UserStatus.ONLINE : (current.statusDefault ?? UserStatus.ONLINE),
		statusText: current.statusExpiresAt ? '' : (current.statusText ?? ''),
		statusSource: current.statusSource ?? 'manual',
	};

// Single-process presence service. Live sockets are ephemeral and are never copied between servers.
export class Presence extends ServiceClassInternal implements IPresence {
	protected name = 'presence';

	private sockets = new Map<string, Map<string, UserStatus>>();

	private pending = new Map<string, Promise<boolean>>();

	private timers = new Map<string, NodeJS.Timeout>();

	private broadcastEnabled = false;

	private stopWatchingBroadcast?: () => void;

	private peak = 0;

	async initialize() {
		// Nothing from a previous monolith process can still own a socket here.
		await Users.updateMany(
			{ type: 'user', active: true, status: { $in: [UserStatus.ONLINE, UserStatus.AWAY, UserStatus.BUSY] } },
			{ $set: { status: UserStatus.OFFLINE, statusConnection: UserStatus.OFFLINE } },
		);
		const temporary = await Users.find(
			{ active: true, type: 'user', statusExpiresAt: { $type: 'date' } },
			{ projection: { _id: 1, statusExpiresAt: 1 } },
		).toArray();
		for (const user of temporary) {
			if (!user.statusExpiresAt) continue;
			if (user.statusExpiresAt.getTime() <= Date.now()) await this.refresh(user._id);
			else this.schedule(user._id, user.statusExpiresAt);
		}
		this.stopWatchingBroadcast = await watchPresenceBroadcast(this);
		trackPresence(lifecycle, 'local');
	}

	private schedule(uid: string, expires?: Date) {
		clearTimeout(this.timers.get(uid));
		this.timers.delete(uid);
		if (!expires) return;
		const delay = Math.min(2147483647, Math.max(0, expires.getTime() - Date.now()));
		this.timers.set(
			uid,
			setTimeout(() => {
				this.timers.delete(uid);
				void this.refresh(uid).catch((err) => {
					SystemLogger.error({ msg: 'Failed to expire temporary status', err });
					this.schedule(uid, new Date(Date.now() + 30000));
				});
			}, delay).unref(),
		);
	}

	// Serialize one user's disconnect, reconnect and timer updates. Other users run independently.
	private async refresh(uid: string, preferred?: UserStatus, text?: string, until?: Date) {
		const previous = this.pending.get(uid);
		const next = (previous ?? Promise.resolve(true)).catch(() => false).then(() => this.applyStatus(uid, preferred, text, until));
		this.pending.set(uid, next);
		try {
			return await next;
		} finally {
			if (this.pending.get(uid) === next) this.pending.delete(uid);
		}
	}

	private async applyStatus(uid: string, preferred?: UserStatus, text?: string, until?: Date) {
		const current = await Users.findOneById(uid, {
			projection: {
				status: 1,
				statusConnection: 1,
				statusDefault: 1,
				active: 1,
				statusSource: 1,
				statusText: 1,
				statusExpiresAt: 1,
				previousState: 1,
			},
		});
		if (!current?.active) return false;
		const expired = current.statusExpiresAt && current.statusExpiresAt.getTime() <= Date.now();
		const prior = getPreviousState(current);
		const connection = getConnectionStatus(this.sockets.get(uid));
		const manual = preferred ?? (expired ? prior.statusDefault : current.statusDefault) ?? UserStatus.ONLINE;
		const status = connection === UserStatus.OFFLINE || manual === UserStatus.ONLINE ? connection : manual;
		const changed = Boolean(preferred || expired);
		const timer = changed ? until : current.statusExpiresAt;
		if (!changed && status === current.status && connection === current.statusConnection) {
			if (timer && !this.timers.has(uid)) this.schedule(uid, timer);
			return true;
		}
		const clear: string[] = [];
		if (changed) {
			clear.push('statusId');
			if (!until) clear.push('statusExpiresAt', 'previousState');
		}
		const user = await Users.updatePresenceAndStatus(
			uid,
			{
				status,
				statusConnection: connection,
				...(changed && {
					statusDefault: manual,
					statusSource: preferred ? 'manual' : prior.statusSource,
					statusText: text ?? (expired ? prior.statusText : current.statusText) ?? '',
				}),
				...(until && { statusExpiresAt: until, previousState: prior }),
			},
			clear,
			{ active: true },
		);
		if (user) this.schedule(uid, timer);
		if (user && this.broadcastEnabled) api.broadcast('presence.status', { user, previousStatus: current.status });
		return !!user;
	}

	async newConnection(uid?: string, session?: string) {
		if (!uid || !session) return;
		const sockets = this.sockets.get(uid) ?? new Map<string, UserStatus>();
		sockets.set(session, UserStatus.ONLINE);
		this.sockets.set(uid, sockets);
		this.peak = Math.max(this.peak, this.getConnectionCount().current);
		await this.refresh(uid);
		return { uid, connectionId: session };
	}

	async removeConnection(uid?: string, session?: string) {
		if (!uid || !session || !this.sockets.get(uid)?.delete(session)) return;
		if (!this.sockets.get(uid)?.size) this.sockets.delete(uid);
		await this.refresh(uid);
		return { uid, session };
	}

	async updateConnection(uid: string, connectionId: string) {
		if (!this.sockets.get(uid)?.has(connectionId)) return this.newConnection(uid, connectionId);
		return { uid, connectionId };
	}

	async setConnectionStatus(uid: string, status: UserStatus, session: string) {
		const sockets = this.sockets.get(uid);
		if (!sockets?.has(session)) return false;
		sockets.set(session, status);
		return this.refresh(uid);
	}

	async setStatus(uid: string, status: UserStatus, text?: string, expires?: Date) {
		return this.refresh(uid, status, text, expires);
	}

	override async stopped() {
		this.stopWatchingBroadcast?.();
		for (const timer of this.timers.values()) clearTimeout(timer);
		this.timers.clear();
	}

	getConnectionCount() {
		const current = [...this.sockets.values()].reduce((total, items) => total + items.size, 0);
		return { current, max: this.peak };
	}

	getPeakConnections(reset = false) {
		const { peak } = this;
		if (reset) this.resetPeakConnections();
		return peak;
	}

	resetPeakConnections() {
		this.peak = this.getConnectionCount().current;
	}

	toggleBroadcast(enabled: boolean) {
		this.broadcastEnabled = enabled;
	}

	async removeLostConnections(): Promise<string[]> {
		return [];
	}

	async setActiveState() {
		return false;
	}

	async endActiveState() {
		return false;
	}

	async clearActiveState() {
		return false;
	}
}
