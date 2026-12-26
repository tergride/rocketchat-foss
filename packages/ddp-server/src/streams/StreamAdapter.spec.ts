import type { DDPSubscription } from '@rocket.chat/streamer';
import WebSocket from 'ws';

import { createStreamAdapter } from './StreamAdapter';
import { Server } from '../Server';
import { makeSession, makeSubscription as makeSubscriptionPacket, sentPackets } from '../__tests__/helpers';
import { preframe } from '../codec';

jest.mock('@rocket.chat/logger', () => ({
	Logger: jest.fn().mockReturnValue({
		error: jest.fn(),
	}),
}));

const Stream = createStreamAdapter(new Server());
const stream = new Stream('notify-all');

function makeSubscription({ readyState = WebSocket.OPEN as number, connectionId = 'c1' } = {}) {
	const session = {
		meteorClient: false,
		ws: { readyState, close: jest.fn() },
		sendFrames: jest.fn<Promise<void>, [unknown]>().mockResolvedValue(undefined),
	};
	const subscription = { client: session, connection: { id: connectionId }, stop: jest.fn(), _isDeactivated: () => false };

	return { eventName: 'event', subscription } as unknown as DDPSubscription & { subscription: typeof subscription };
}

describe('Stream subscription cancellation', () => {
	function setup() {
		const server = new Server();
		const Adapter = createStreamAdapter(server);
		const rooms = new Adapter('room-messages');
		const session = makeSession();
		const packet = makeSubscriptionPacket(rooms.subscriptionName);
		return { server, rooms, session, packet };
	}

	it.each([
		{ action: 'disconnect', allowed: true },
		{ action: 'unsubscribe', allowed: true },
		{ action: 'unsubscribe', allowed: false },
	])('does not revive or answer a stopped publication after $action (allowed: $allowed)', async ({ action, allowed }) => {
		const { server, rooms, session, packet } = setup();
		let finish!: (allowed: boolean) => void;
		const permission = new Promise<boolean>((resolve) => {
			finish = resolve;
		});
		rooms.allowRead(() => permission);

		const subscribing = server.subscribe(session, packet);
		expect(session.subscriptions.has(packet.id)).toBe(true);
		if (action === 'disconnect') {
			session.ws.readyState = WebSocket.CLOSED;
			session.emit('close');
		} else {
			session.subscriptions.get(packet.id)?.stop();
		}
		finish(allowed);
		await subscribing;

		expect(sentPackets(session)).toEqual(action === 'disconnect' ? [] : [{ msg: 'nosub', id: packet.id }]);
		expect(session.subscriptions.size).toBe(0);
		expect(session.listenerCount('close')).toBe(0);
		expect(rooms.subscriptions.size).toBe(0);
	});

	it.each(['unsubscribe', 'resubscribe', 'socket closing'])('skips a pending delivery after %s during the emit check', async (action) => {
		const { server, rooms, session, packet } = setup();
		rooms.allowRead('all');
		await server.subscribe(session, packet);
		session.sendFrames = jest.fn(async () => undefined);
		let finish!: (allowed: boolean) => void;
		const permission = new Promise<boolean>((resolve) => {
			finish = resolve;
		});
		rooms.allowEmit(() => permission);

		const delivery = rooms.sendToManySubscriptions(rooms.subscriptions, undefined, 'room1', [], '{"msg":"changed"}');
		if (action === 'socket closing') {
			session.ws.readyState = WebSocket.CLOSING;
		} else {
			session.subscriptions.get(packet.id)?.stop();
			if (action === 'resubscribe') {
				await server.subscribe(session, packet);
			}
		}
		finish(true);
		await delivery;

		expect(session.sendFrames).not.toHaveBeenCalled();
		session.emit('close');
		expect(rooms.subscriptions.size).toBe(0);
	});

	it('allows the same ID to subscribe again after cancellation and cleans up on disconnect', async () => {
		const { server, rooms, session, packet } = setup();
		rooms.allowRead('all');
		const subscribing = server.subscribe(session, packet);
		session.subscriptions.get(packet.id)?.stop();
		await subscribing;
		await server.subscribe(session, packet);

		expect(sentPackets(session).map(({ msg }) => msg)).toEqual(['nosub', 'added', 'ready']);
		expect(rooms.subscriptions.size).toBe(1);
		session.emit('close');
		expect(rooms.subscriptions.size).toBe(0);
	});
});

describe('Stream adapter fan-out', () => {
	const message = '{"msg":"changed","collection":"stream-notify-all"}';
	let consoleError: jest.SpyInstance;
	let consoleWarn: jest.SpyInstance;

	beforeEach(() => {
		stream.retransmitToSelf = false;
		stream.allowEmit('all');
		consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
	});

	afterEach(() => {
		consoleError.mockRestore();
		consoleWarn.mockRestore();
	});

	it('frames the message once and writes it to every open subscriber', async () => {
		const first = makeSubscription();
		const second = makeSubscription({ connectionId: 'c2' });

		await stream.sendToManySubscriptions(new Set([first, second]), undefined, 'event', [], message);

		expect(first.subscription.client.sendFrames).toHaveBeenCalledWith(preframe(message));
		expect(second.subscription.client.sendFrames).toHaveBeenCalledWith(preframe(message));
		expect(first.subscription.client.sendFrames.mock.calls[0][0]).toBe(second.subscription.client.sendFrames.mock.calls[0][0]);
	});

	it('stops and closes a subscription whose socket is no longer open instead of writing to it', async () => {
		const closed = makeSubscription({ readyState: WebSocket.CLOSING });

		await stream.sendToManySubscriptions(new Set([closed]), undefined, 'event', [], message);

		expect(closed.subscription.stop).toHaveBeenCalledTimes(1);
		expect(closed.subscription.client.ws.close).toHaveBeenCalledTimes(1);
		expect(closed.subscription.client.sendFrames).not.toHaveBeenCalled();
	});

	it('skips the originating connection unless the stream retransmits to self', async () => {
		const origin = makeSubscription();
		const other = makeSubscription({ connectionId: 'c2' });

		await stream.sendToManySubscriptions(new Set([origin, other]), origin.subscription.connection, 'event', [], message);

		expect(origin.subscription.client.sendFrames).not.toHaveBeenCalled();
		expect(other.subscription.client.sendFrames).toHaveBeenCalledTimes(1);

		stream.retransmitToSelf = true;
		await stream.sendToManySubscriptions(new Set([origin]), origin.subscription.connection, 'event', [], message);

		expect(origin.subscription.client.sendFrames).toHaveBeenCalledTimes(1);
	});

	it('skips subscribers the emit rules deny', async () => {
		stream.allowEmit(async function (this: { connection: { id: string } }) {
			return this.connection.id === 'allowed';
		});
		const denied = makeSubscription();
		const allowed = makeSubscription({ connectionId: 'allowed' });

		await stream.sendToManySubscriptions(new Set([denied, allowed]), undefined, 'event', [], message);

		expect(denied.subscription.client.sendFrames).not.toHaveBeenCalled();
		expect(allowed.subscription.client.sendFrames).toHaveBeenCalledTimes(1);
	});

	it('isolates a rejected emit rule and still delivers to the next recipient', async () => {
		const failure = new Error('emit check failed');
		stream.allowEmit(async function (this: { connection: { id: string } }) {
			if (this.connection.id === 'failing') {
				throw failure;
			}
			return true;
		});
		const failing = makeSubscription({ connectionId: 'failing' });
		const next = makeSubscription({ connectionId: 'next' });

		await stream.sendToManySubscriptions(new Set([failing, next]), undefined, 'event', [], message);

		expect(failing.subscription.client.sendFrames).not.toHaveBeenCalled();
		expect(next.subscription.client.sendFrames).toHaveBeenCalledTimes(1);
		expect(consoleError).toHaveBeenCalledWith(expect.any(String), failure);
	});

	describe('when the socket rejects the write', () => {
		const destroyed = Object.assign(new Error('write after destroy'), { code: 'ERR_STREAM_DESTROYED' });

		it('stops and closes a destroyed stream whose socket is no longer open', async () => {
			const failing = makeSubscription();
			failing.subscription.client.sendFrames.mockImplementation(async () => {
				failing.subscription.client.ws.readyState = WebSocket.CLOSED;
				throw destroyed;
			});

			await stream.sendToManySubscriptions(new Set([failing]), undefined, 'event', [], message);

			expect(consoleWarn).toHaveBeenCalledWith('Trying to send data to destroyed stream, closing connection.');
			expect(failing.subscription.stop).toHaveBeenCalledTimes(1);
			expect(failing.subscription.client.ws.close).toHaveBeenCalledTimes(1);
			expect(consoleError).toHaveBeenCalledWith('Error trying to send data to stream.', destroyed);
		});

		it('only logs a destroyed stream whose socket still reports open', async () => {
			const failing = makeSubscription();
			failing.subscription.client.sendFrames.mockRejectedValue(destroyed);

			await stream.sendToManySubscriptions(new Set([failing]), undefined, 'event', [], message);

			expect(consoleWarn).toHaveBeenCalledTimes(1);
			expect(failing.subscription.stop).not.toHaveBeenCalled();
			expect(failing.subscription.client.ws.close).not.toHaveBeenCalled();
		});

		it('logs any other error and carries on with the next subscriber', async () => {
			const failure = new Error('boom');
			const failing = makeSubscription();
			failing.subscription.client.sendFrames.mockRejectedValue(failure);
			const next = makeSubscription({ connectionId: 'c2' });

			await stream.sendToManySubscriptions(new Set([failing, next]), undefined, 'event', [], message);

			expect(consoleWarn).not.toHaveBeenCalled();
			expect(consoleError).toHaveBeenCalledWith('Error trying to send data to stream.', failure);
			expect(failing.subscription.stop).not.toHaveBeenCalled();
			expect(next.subscription.client.sendFrames).toHaveBeenCalledTimes(1);
		});
	});
});
