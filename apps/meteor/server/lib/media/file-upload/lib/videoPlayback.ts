import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers';
import { setTimeout as delay } from 'node:timers/promises';

import type { IUpload } from '@rocket.chat/core-typings';

const MiB = 1024 * 1024;
const rates = new Map<string, number>();
const recent = new Map<string, Promise<Buffer>>();

function version(file: IUpload) {
	return JSON.stringify([file.store, file._id, file.size, file._updatedAt, file.hashes?.sha256]);
}

// ffprobe already measures duration for the poster. Playback must also work without that hint.
export function rememberVideoRate(file: IUpload, duration: number) {
	if (!file.size || !Number.isFinite(duration) || duration <= 0) {
		return;
	}
	const key = version(file);
	rates.delete(key);
	if (rates.size >= 4096) {
		const oldest = rates.keys().next();
		if (!oldest.done) {
			rates.delete(oldest.value);
		}
	}
	rates.set(key, Math.max(MiB, (2 * file.size) / duration));
}

let previous = performance.eventLoopUtilization();
let lastSample = performance.now();
let interval = 6;
let nextRead = Promise.resolve();

function readInterval() {
	const now = performance.now();
	if (now - lastSample >= 500) {
		const current = performance.eventLoopUtilization();
		const { utilization } = performance.eventLoopUtilization(current, previous);
		if (utilization > 0.85) {
			interval = Math.min(16, interval + 2);
		} else if (utilization < 0.7) {
			interval = Math.max(6, interval - 1);
		}
		previous = current;
		lastSample = now;
	}
	return interval;
}

// Keep one place in the queue per reader. Charge for bytes, including nonstandard GridFS chunk sizes.
export function createVideoReader(
	file: IUpload,
	read: (start: number, end: number) => Promise<Buffer>,
	closed: () => boolean,
	playback: boolean,
) {
	const key = version(file);
	let due = 0;
	return async (start: number, end: number) => {
		const wait = due - performance.now();
		if (wait > 0) {
			await delay(wait);
		}
		if (closed()) {
			return;
		}

		const length = end - start + 1;
		if (!playback && readInterval() === 6) {
			return read(start, end);
		}
		const turn = nextRead;
		nextRead = turn.then(() => (closed() ? undefined : delay(Math.ceil((readInterval() * length) / (255 * 1024)))));
		await turn;
		if (closed()) {
			return;
		}

		const rate = playback && rates.get(key);
		due = rate ? performance.now() + (1000 * length) / rate : 0;
		if (!playback || !file.complete || !file._updatedAt || file.encryption || file.content) {
			return read(start, end);
		}

		// Share only identical ranges of the same version after each request's access check.
		// At most 16 windows (<= 1 MiB each), for a single burst of concurrent viewers.
		const id = `${key}:${start}:${end}`;
		const existing = recent.get(id);
		if (existing) {
			return existing;
		}
		const data = read(start, end);
		if (recent.size < 16 && length <= MiB) {
			recent.set(id, data);
			const forget = () => {
				if (recent.get(id) === data) {
					recent.delete(id);
				}
			};
			setTimeout(forget, 250).unref();
			void data.catch(forget);
		}
		return data;
	};
}
