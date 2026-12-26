import { api, MediaCall, Settings, VideoConf } from '@rocket.chat/core-services';
import { mockModel } from '@rocket.chat/models/testing';

import { NotificationsModule } from './notifications.module';
import { Streamer } from './streamer.module';
import type { IPublication } from './types';

jest.mock('@rocket.chat/core-services', () => ({
	...jest.requireActual('@rocket.chat/core-services'),
	VideoConf: { validateAction: jest.fn() },
	MediaCall: { processSerializedSignal: jest.fn() },
	Settings: { get: jest.fn() },
}));

const mockLogError = jest.fn();

jest.mock('@rocket.chat/logger', () => ({
	Logger: jest.fn().mockReturnValue({
		error: (...args: unknown[]) => mockLogError(...args),
	}),
}));

class TestStreamer extends Streamer<any> {
	static methods: Record<string, (this: unknown, eventName: string, ...args: unknown[]) => Promise<void>> = {};

	registerPublication(): void {
		// noop
	}

	registerMethod(methods: typeof TestStreamer.methods): void {
		Object.assign(TestStreamer.methods, methods);
	}

	changedPayload(): string {
		return 'payload';
	}
}

const validateAction = jest.mocked(VideoConf.validateAction);
const processSerializedSignal = jest.mocked(MediaCall.processSerializedSignal);
const subscriptionsModel = {
	find: jest.fn(),
	countByRoomIdAndUserId: jest.fn(),
	findByRoomIdAndNotUserId: jest.fn(),
};
const roomsModel = { findOneById: jest.fn() };
const usersModel = {
	findOneById: jest.fn(),
};

const { countByRoomIdAndUserId, findByRoomIdAndNotUserId } = subscriptionsModel;

describe('NotificationsModule', () => {
	beforeAll(() => {
		mockModel('Subscriptions', subscriptionsModel);
		mockModel('Users', usersModel);
		mockModel('Rooms', roomsModel);
	});

	let notifications: NotificationsModule;

	beforeEach(() => {
		mockLogError.mockClear();
		roomsModel.findOneById.mockReset();
		jest.spyOn(api, 'broadcast').mockResolvedValue();
		notifications = new NotificationsModule(TestStreamer as any, 'self');
		notifications.configure();
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	describe('rooms-changed', () => {
		const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

		function open() {
			const stream = notifications.streamUser as unknown as Streamer<'notify-user'>;
			let resolve!: (rooms: { rid: string }[]) => void;
			let reject!: (error: Error) => void;
			const rooms = new Promise<{ rid: string }[]>((accept, fail) => {
				resolve = accept;
				reject = fail;
			});
			subscriptionsModel.find.mockReturnValueOnce({ toArray: () => rooms });
			const send = jest.fn();
			const session = { userId: 'viewer', socket: { send } };
			const onStop = jest.fn<void, [() => void]>();
			const publication = {
				_session: session as typeof session | null,
				_isDeactivated: () => publication._session === null,
				onStop,
			};
			const payload = jest.spyOn(stream, 'changedPayload');
			stream.__emit('_afterPublish', stream, publication, 'viewer/rooms-changed');
			const stop = () => {
				publication._session = null;
				for (const [callback] of onStop.mock.calls) callback();
			};
			return { stream, send, snapshot: { resolve, reject }, stop, payload };
		}

		it('detaches immediately if stopped during the initial lookup', async () => {
			const { stream, snapshot, stop } = open();
			const on = jest.spyOn(stream, 'on');
			stop();
			snapshot.resolve([{ rid: 'room' }]);
			await flush();
			expect(on).not.toHaveBeenCalled();
			expect(stream.listenerCount('viewer')).toBe(0);
			expect(stream.listenerCount('room')).toBe(0);
		});

		it('keeps new memberships and ignores stale ones while the initial list loads', async () => {
			const { stream, snapshot, send, stop } = open();
			roomsModel.findOneById.mockResolvedValueOnce({ _id: 'new' });
			stream.__emit('viewer', 'inserted', { rid: 'new' });
			stream.__emit('viewer', 'removed', { rid: 'gone' });
			roomsModel.findOneById.mockResolvedValueOnce({ _id: 'both' });
			stream.__emit('viewer', 'inserted', { rid: 'both' });
			snapshot.resolve([{ rid: 'gone' }, { rid: 'other' }, { rid: 'both' }]);
			await flush();

			expect(stream.listenerCount('gone')).toBe(0);
			stream.__emit('new', 'updated', {});
			stream.__emit('other', 'updated', {});
			stream.__emit('both', 'updated', {});
			expect(send).toHaveBeenCalledTimes(5);
			stop();
			expect(stream.listenerCount('new')).toBe(0);
			expect(stream.listenerCount('other')).toBe(0);
		});

		it('registers a room only once for duplicate inserts', async () => {
			const { stream, snapshot, send, stop } = open();
			roomsModel.findOneById.mockResolvedValue({ _id: 'room' });
			snapshot.resolve([]);
			await flush();
			stream.__emit('viewer', 'inserted', { rid: 'room' });
			stream.__emit('viewer', 'inserted', { rid: 'room' });
			await flush();
			stream.__emit('room', 'updated', {});
			expect(roomsModel.findOneById).toHaveBeenCalledTimes(1);
			expect(send).toHaveBeenCalledTimes(2);
			stop();
		});

		it('does not send a stale insert after leaving and rejoining the same room', async () => {
			const { stream, snapshot, payload, stop } = open();
			snapshot.resolve([]);
			await flush();
			const fresh = { _id: 'room', name: 'new' };
			roomsModel.findOneById.mockResolvedValueOnce({ _id: 'room', name: 'old' }).mockResolvedValueOnce(fresh);
			stream.__emit('viewer', 'inserted', { rid: 'room' });
			stream.__emit('viewer', 'removed', { rid: 'room' });
			stream.__emit('viewer', 'inserted', { rid: 'room' });
			await flush();

			expect(payload).toHaveBeenCalledTimes(1);
			expect(payload).toHaveBeenCalledWith('stream-notify-user', 'id', { eventName: 'viewer/rooms-changed', args: ['inserted', fresh] });
			stop();
		});

		it('handles lookup failures and missing rooms without sending invalid data', async () => {
			const { stream, snapshot, send, stop } = open();
			const failure = new Error('lookup failed');
			snapshot.reject(failure);
			await flush();
			roomsModel.findOneById.mockRejectedValueOnce(failure).mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: 'valid' });
			for (const rid of ['failed', 'missing', 'valid']) {
				stream.__emit('viewer', 'inserted', { rid });
			}
			await flush();

			expect(mockLogError).toHaveBeenCalledTimes(2);
			expect(send).toHaveBeenCalledTimes(1);
			stop();
		});
	});

	it.each([
		['visitor', true],
		['other', false],
	])('reads the room once for a Livechat typing subscription (%s)', async (token, allowed) => {
		const stream = notifications.streamRoom as unknown as Streamer<'notify-room'>;
		roomsModel.findOneById.mockResolvedValue({ t: 'l', v: { token: 'visitor' } });

		expect(await stream.isReadAllowed({} as IPublication, 'room/typing', [{ token }])).toBe(allowed);
		expect(roomsModel.findOneById).toHaveBeenCalledTimes(1);
	});

	describe('notify-user allowWrite', () => {
		// `isWriteAllowed` is public on the concrete Streamer class but not on the IStreamer
		// interface that `streamUser` is typed as, so cast to reach it.
		const writeAllowed = (eventName: string, ...args: unknown[]) =>
			(notifications.streamUser as unknown as Streamer<'notify-user'>).isWriteAllowed({ userId: 'userId' } as any, eventName, args);

		beforeEach(() => {
			validateAction.mockReset();
			validateAction.mockResolvedValue(true);
			processSerializedSignal.mockReset();
			processSerializedSignal.mockResolvedValue(undefined);
			countByRoomIdAndUserId.mockReset();
			findByRoomIdAndNotUserId.mockReset();
		});

		['force_logout', 'notification', 'message', 'uiInteraction', 'subscriptions-changed', 'webdav', 'banners'].forEach((event) => {
			it(`should deny a logged-in client writing "${event}" to another user's stream`, async () => {
				expect(await writeAllowed(`victim/${event}`, { foo: 'bar' })).toBe(false);
			});
		});

		it("should deny writes even to the client's own stream", async () => {
			expect(await writeAllowed(`userId/force_logout`, undefined)).toBe(false);
		});

		it('should accept "video-conference" and delegate authorization to VideoConf.validateAction', async () => {
			const result = await writeAllowed(`userId/video-conference`, {
				action: 'call-start',
				params: { callId: '123', uid: '456', rid: '789' },
			});

			expect(result).toBe(true);
			expect(validateAction).toHaveBeenCalledTimes(1);
			expect(validateAction).toHaveBeenCalledWith('call-start', 'userId', { callId: '123', uid: '456', rid: '789' });
		});

		it('should process "media-calls" signals server-side and never broadcast them', async () => {
			const signal = '{"type":"offer"}';
			const result = await writeAllowed(`userId/media-calls`, signal);

			expect(result).toBe(false);
			expect(processSerializedSignal).toHaveBeenCalledTimes(1);
			expect(processSerializedSignal).toHaveBeenCalledWith('userId', signal);
		});
	});

	describe('notify-room-users allowWrite', () => {
		const writeAllowed = (eventName: string, ...args: unknown[]) =>
			(notifications.streamRoomUsers as unknown as Streamer<'notify-room-users'>).isWriteAllowed(
				{ userId: 'attacker' } as any,
				eventName,
				args,
			);

		beforeEach(() => {
			countByRoomIdAndUserId.mockReset();
			countByRoomIdAndUserId.mockResolvedValue(1); // attacker is subscribed to the room
			findByRoomIdAndNotUserId.mockReset();
			findByRoomIdAndNotUserId.mockReturnValue({ toArray: async () => [{ u: { _id: 'victim' } }] } as any);
		});

		['force_logout', 'notification', 'message', 'uiInteraction', 'subscriptions-changed', 'webdav', 'banners'].forEach((event) => {
			it(`should deny and not relay an arbitrary "${event}" event to other room members`, async () => {
				const emitSpy = jest.spyOn(notifications.streamUser, 'emit');

				const result = await writeAllowed(`room1/${event}`, { foo: 'bar' });

				expect(result).toBe(false);
				expect(findByRoomIdAndNotUserId).not.toHaveBeenCalled();
				expect(emitSpy).not.toHaveBeenCalled();
			});
		});

		it('should not relay anything for a user not subscribed to the room', async () => {
			countByRoomIdAndUserId.mockResolvedValue(0);
			const emitSpy = jest.spyOn(notifications.streamUser, 'emit');

			const result = await writeAllowed('room1/video-conference', {
				action: 'call-start',
				params: { callId: '123', uid: 'victim', rid: 'room1' },
			});

			expect(result).toBe(false);
			expect(findByRoomIdAndNotUserId).not.toHaveBeenCalled();
			expect(emitSpy).not.toHaveBeenCalled();
		});

		['video-conference', 'userData'].forEach((event) => {
			it(`should relay "${event}" event to other room members`, async () => {
				const emitSpy = jest.spyOn(notifications.streamUser, 'emit');

				const result = await writeAllowed(`room1/${event}`, { foo: 'bar' });

				expect(result).toBe(false);
				expect(findByRoomIdAndNotUserId).toHaveBeenCalled();
				expect(emitSpy).toHaveBeenCalled();
			});
		});
	});

	describe('stream relay', () => {
		it('relays a broadcasting emit to the other processes, tagged with this origin', () => {
			const broadcast = jest.mocked(api.broadcast);

			notifications.streamCannedResponses.emit('canned-responses', { type: 'removed', _id: 'c1' });

			expect(broadcast).toHaveBeenCalledTimes(1);
			expect(broadcast).toHaveBeenCalledWith('stream', {
				stream: 'canned-responses',
				eventName: 'canned-responses',
				args: [{ type: 'removed', _id: 'c1' }],
				origin: 'self',
			});
		});

		it('relays emits on the presence stream too', () => {
			const broadcast = jest.mocked(api.broadcast);

			notifications.streamPresence.emit('uid1', ['alice', 1] as any);

			expect(broadcast).toHaveBeenCalledWith('stream', expect.objectContaining({ stream: 'user-presence', eventName: 'uid1' }));
		});

		it('does not relay an emit meant for this instance only', () => {
			const broadcast = jest.mocked(api.broadcast);

			notifications.notifyRoomInThisInstance('room1', 'user-activity', 'alice', []);

			expect(broadcast).not.toHaveBeenCalled();
		});

		it('delivers relayed events without relaying them again', () => {
			const broadcast = jest.mocked(api.broadcast);
			const emit = jest.spyOn(notifications.streamRoom, '_emit');

			notifications.deliverRelayed({ stream: 'notify-room', eventName: 'room1/user-activity', args: ['alice', []], origin: 'other' });

			expect(emit).toHaveBeenCalledWith('room1/user-activity', ['alice', []], undefined, false);
			expect(broadcast).not.toHaveBeenCalled();
		});

		it('ignores relayed events for a stream this process does not host', () => {
			expect(() => notifications.deliverRelayed({ stream: 'no-such-stream', eventName: 'x', args: [], origin: 'other' })).not.toThrow();
		});
	});

	describe('user activity', () => {
		const writeRoom = (userId: string | null, eventName: string, ...args: unknown[]) =>
			TestStreamer.methods['stream-notify-room'].call({ userId, connection: {} }, eventName, ...args);

		let emitToOne: jest.SpyInstance;

		beforeEach(() => {
			jest.mocked(Settings.get).mockResolvedValue(false);
			usersModel.findOneById.mockResolvedValue({ username: 'alice' } as any);
			emitToOne = jest.spyOn(api, 'emitToOne').mockResolvedValue();
		});

		it('reports an accepted user-activity write to one instance of each listening service', async () => {
			await writeRoom('u1', 'room1/user-activity', 'alice', ['user-typing'], {});

			expect(emitToOne).toHaveBeenCalledTimes(1);
			expect(emitToOne).toHaveBeenCalledWith('room.user-activity', { rid: 'room1', uid: 'u1', activities: ['user-typing'] });
		});

		it('does not report a write the stream rejects', async () => {
			await writeRoom('u1', 'room1/user-activity', 'mallory', ['user-typing'], {});

			expect(emitToOne).not.toHaveBeenCalled();
		});

		it('does not report activity relayed from another process', () => {
			notifications.deliverRelayed({
				stream: 'notify-room',
				eventName: 'room1/user-activity',
				args: ['alice', ['user-typing']],
				origin: 'other',
			});

			expect(emitToOne).not.toHaveBeenCalled();
		});
	});
});
