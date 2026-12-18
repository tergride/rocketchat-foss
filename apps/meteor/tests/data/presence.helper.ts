import type { TestContext } from 'node:test';

import type { Credentials } from '@rocket.chat/api-client';
import { isRecord } from '@rocket.chat/tools';
import { expect } from 'chai';

import { api, apiUrl, request } from './api-data';
import { retry } from './retry';
import { withTimeout } from './utils';

export async function connectPresence(t: TestContext, credentials: Credentials): Promise<void> {
	const socket = await openPresence(credentials);
	t.after(() => socket.close());
}

export async function openPresence(credentials: Credentials): Promise<WebSocket> {
	const url = new URL('/websocket', apiUrl);
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	const socket = new WebSocket(url);
	try {
		await loginPresence(socket, credentials);
		return socket;
	} catch (error) {
		socket.close();
		throw error;
	}
}

async function loginPresence(socket: WebSocket, credentials: Credentials): Promise<void> {
	await withTimeout(
		(signal) =>
			new Promise<void>((resolve, reject) => {
				signal.onabort = () => reject(new Error('DDP login timed out'));
				socket.onerror = () => reject(new Error('DDP connection failed'));
				socket.onclose = () => reject(new Error('DDP connection closed during login'));
				socket.onopen = () => socket.send(JSON.stringify({ msg: 'connect', version: '1', support: ['1'] }));
				socket.onmessage = ({ data }) => {
					try {
						const frame: unknown = JSON.parse(data);
						if (!isRecord(frame)) {
							throw new Error('Invalid DDP frame');
						}
						if (frame.msg === 'ping') {
							socket.send(JSON.stringify({ msg: 'pong', id: frame.id }));
						}
						if (frame.msg === 'connected') {
							const params = [{ resume: credentials['X-Auth-Token'] }];
							socket.send(JSON.stringify({ msg: 'method', method: 'login', id: 'login', params }));
						}
						if (frame.msg === 'result' && frame.id === 'login') {
							if (!isRecord(frame.result) || frame.result.id !== credentials['X-User-Id']) {
								throw new Error('DDP login failed');
							}
							resolve();
						}
					} catch (error) {
						reject(error);
					}
				};
			}),
		5000,
	);

	await retry(
		'wait for the DDP connection to be reflected in presence',
		async () => {
			const { body } = await request.get(api('users.getStatus')).set(credentials).expect(200);
			expect(body.connectionStatus).to.equal('online');
			expect(body.status).to.equal('online');
		},
		{ retries: 20, delayMs: 50 },
	);
}
