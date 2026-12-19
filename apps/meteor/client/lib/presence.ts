import type { IUser, UserPresence } from '@rocket.chat/core-typings';
import { UserStatus } from '@rocket.chat/core-typings';
import type { EventHandlerOf } from '@rocket.chat/emitter';
import { Emitter } from '@rocket.chat/emitter';

import { sdk } from './SDKClient';
import { getSubscriptionRetryDelay } from './sdk/subscriptionRetry';
import { subscribeRaw } from '../meteor/connection';

type InternalEvents = {
	remove: IUser['_id'];
	reset: undefined;
};

type ExternalEvents = {
	[key: string]: UserPresence | undefined;
};

type Events = InternalEvents & ExternalEvents;

const emitter = new Emitter<Events>();

const store = new Map<string, UserPresence>();

const isUid = (eventType: keyof Events): eventType is UserPresence['_id'] =>
	Boolean(eventType) && typeof eventType === 'string' && !['reset', 'remove'].includes(eventType);

let generation = 0;

const update: EventHandlerOf<ExternalEvents, string> = (update) => {
	if (update?._id) {
		store.set(update._id, { ...store.get(update._id), ...update, ...(status === 'disabled' && { status: UserStatus.DISABLED }) });
	}
};

const notify = (presence: UserPresence): void => {
	if (presence._id && (emitter.has(presence._id) || store.has(presence._id))) {
		update(presence);
		emitter.emit(presence._id, store.get(presence._id));
	}
};

const getPresence = ((): ((uid: UserPresence['_id']) => void) => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let scheduledAt = 0;
	let retryAt = 0;
	const uids = new Set<UserPresence['_id']>();
	const deletedUids = new Set<UserPresence['_id']>();

	const fetch = (delay = 500): void => {
		// A continuously changing list must not postpone the first batch indefinitely.
		const now = Date.now();
		const due = Math.max(now + delay, retryAt);
		if (timer && scheduledAt <= due) return;
		clearTimeout(timer);
		scheduledAt = due;
		timer = setTimeout(async () => {
			timer = undefined;
			if (retryAt) {
				retryAt = 0;
				// Rebuild the watch list and snapshot after the gap. A user may have left or reappeared during the wait.
				resync();
				if (deletedUids.size) fetch();
				return;
			}
			const currentUids = new Set(uids);
			uids.clear();

			const ids = Array.from(currentUids);
			const removed = Array.from(deletedUids);

			deletedUids.clear();
			const requestGeneration = generation;
			if (ids.length || removed.length) {
				const subscription = subscribeRaw('stream-user-presence', '', {
					...(ids.length && { added: ids }),
					...(removed.length && { removed }),
				});
				// The server normally stops incremental commands immediately. Only an explicit rate limit needs replay.
				subscription.onStop((error) => {
					const retryDelay = getSubscriptionRetryDelay(error);
					if (retryDelay === undefined || requestGeneration !== generation) return;

					for (const uid of removed) {
						if (!emitter.has(uid)) deletedUids.add(uid);
					}
					retryAt = Math.max(retryAt, Date.now() + retryDelay);
					clearTimeout(timer);
					timer = undefined;
					fetch();
				});
			}

			if (ids.length === 0) {
				return;
			}

			try {
				const { users } = await sdk.rest.get('/v1/users.presence', { ids });

				if (requestGeneration !== generation) {
					return;
				}

				const fallbackStatus = status === 'disabled' ? UserStatus.DISABLED : UserStatus.OFFLINE;

				users.forEach(({ statusExpiresAt, ...rest }) => {
					if (!store.has(rest._id)) {
						notify({
							...rest,
							...(statusExpiresAt && { statusExpiresAt: new Date(statusExpiresAt) }),
						});
					}
					currentUids.delete(rest._id);
				});

				currentUids.forEach((uid) => {
					if (!store.has(uid)) {
						notify({ _id: uid, status: fallbackStatus });
					}
				});
			} catch {
				if (requestGeneration === generation) {
					currentUids.forEach((item) => {
						if (emitter.has(item) && !store.has(item)) uids.add(item);
					});
					if (uids.size) fetch(Math.min(delay * 2, 30000));
				}
			}
		}, due - now);
	};

	const get = (uid: UserPresence['_id']): void => {
		deletedUids.delete(uid);
		uids.add(uid);
		fetch();
	};
	const stop = (uid: UserPresence['_id']): void => {
		uids.delete(uid);
		deletedUids.add(uid);
		fetch();
	};
	emitter.on('remove', (uid) => {
		if (emitter.has(uid)) {
			return;
		}

		store.delete(uid);
		stop(uid);
	});

	emitter.on('reset', () => {
		uids.clear();
		emitter
			.events()
			.filter(isUid)
			.forEach((uid) => {
				emitter.emit(uid, undefined);
			});
	});

	return get;
})();

const listen = (uid: UserPresence['_id'], handler: EventHandlerOf<ExternalEvents, UserPresence['_id']> | (() => void)): void => {
	if (!uid) {
		return;
	}
	emitter.on(uid, handler);

	const user = store.has(uid) && store.get(uid);
	if (user) {
		return;
	}

	getPresence(uid);
};

const stop = (uid: UserPresence['_id'], handler: EventHandlerOf<ExternalEvents, UserPresence['_id']> | (() => void)): void => {
	emitter.off(uid, handler);
	setTimeout(() => {
		emitter.emit('remove', uid);
	}, 5000);
};

const reset = (): void => {
	generation++;
	store.clear();
	emitter.emit('reset');
};

const resync = (): void => {
	reset();
	emitter.events().filter(isUid).forEach(getPresence);
};

const get = async (uid: UserPresence['_id']): Promise<UserPresence | undefined> =>
	new Promise((resolve) => {
		const user = store.has(uid) && store.get(uid);
		if (user) {
			return resolve(user);
		}

		const callback: EventHandlerOf<ExternalEvents, UserPresence['_id']> = (args): void => {
			resolve(args);
			stop(uid, callback);
		};
		listen(uid, callback);
	});

let status = 'enabled';

const setStatus = (newStatus: 'enabled' | 'disabled'): void => {
	status = newStatus;
	resync();
};

export const Presence = {
	setStatus,
	get status() {
		return status;
	},
	listen,
	stop,
	reset,
	resync,
	notify,
	store,
	get,
};
