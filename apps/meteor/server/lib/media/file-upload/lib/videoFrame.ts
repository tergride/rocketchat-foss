import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Readable } from 'node:stream';
import { addAbortSignal } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

import type { IUpload } from '@rocket.chat/core-typings';

import { getFileRange, setRangeHeaders } from './ranges';
import { rememberVideoRate } from './videoPlayback';

type ReadRange = (start: number, end: number) => Promise<Readable>;

const run = promisify(execFile);
const blockSize = 255 * 1024;
const maxBlocks = 64;

// The probe and decoder seek independently. Share at most 64 GridFS-sized blocks between them.
export function videoBlocks(size: number, read: ReadRange, signal: AbortSignal) {
	const blocks = new Map<number, Promise<Buffer>>();
	return async (position: number, stop: number) => {
		signal.throwIfAborted();
		const start = Math.floor(position / blockSize) * blockSize;
		let block = blocks.get(start);
		if (!block) {
			if (blocks.size >= maxBlocks) {
				throw new Error('Video preview read limit reached');
			}
			const end = Math.min(start + blockSize, size) - 1;
			block = read(start, end).then(async (stream) => {
				const data = await buffer(addAbortSignal(signal, stream));
				if (data.length !== end - start + 1) {
					throw new Error('Unexpected video block size');
				}
				return data;
			});
			blocks.set(start, block);
		}
		return (await block).subarray(position - start, stop - start + 1);
	};
}

async function decodeFrame(url: string, signal: AbortSignal, file: IUpload) {
	const options = { signal, killSignal: 'SIGKILL', env: {}, maxBuffer: 128 * 1024, encoding: 'buffer' } as const;
	const input = [
		'-v',
		'error',
		'-cpucount',
		'1',
		'-max_alloc',
		'67108864',
		'-max_pixels',
		'9437184',
		'-threads',
		'1',
		'-protocol_whitelist',
		'http,tcp',
		'-probesize',
		'524288',
		'-analyzeduration',
		'500000',
	];
	const probe = await run(
		'/opt/ffmpeg/bin/ffprobe',
		[...input, '-select_streams', 'v:0', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', url],
		options,
	);
	const duration = Number(probe.stdout.toString().trim());
	rememberVideoRate(file, duration);
	const offset = Number.isFinite(duration) && duration > 0 ? duration / 5 : 0;
	const { stdout } = await run(
		'/opt/ffmpeg/bin/ffmpeg',
		[
			...input,
			'-nostdin',
			'-filter_threads',
			'1',
			'-ss',
			offset.toFixed(3),
			'-i',
			url,
			'-map',
			'0:V:0',
			'-frames:v',
			'1',
			'-vf',
			'scale=400:300:force_original_aspect_ratio=decrease:force_divisible_by=2',
			'-c:v',
			'libwebp',
			'-quality',
			'70',
			'-f',
			'image2pipe',
			'pipe:1',
		],
		options,
	);
	if (stdout.toString('ascii', 0, 4) !== 'RIFF' || stdout.toString('ascii', 8, 12) !== 'WEBP') {
		throw new Error('No video frame');
	}
	return stdout;
}

export async function videoFrame(file: IUpload, read: ReadRange, signal?: AbortSignal) {
	const size = file.size || 0;
	const timeout = AbortSignal.timeout(10000);
	const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
	deadline.throwIfAborted();
	const nextBlock = videoBlocks(size, read, deadline);
	// A pipe cannot seek to a trailing MP4 index. Expose only this upload on a short-lived loopback URL.
	const path = `/${randomUUID()}`;
	const server = createServer(async (req, res) => {
		if (req.url !== path || req.method !== 'GET') {
			res.writeHead(404).end();
			return;
		}
		const range = getFileRange(file, req);
		res.setHeader('Accept-Ranges', 'bytes');
		res.setHeader('Content-Length', size);
		setRangeHeaders(range, file, res);
		if (range?.outOfRange) {
			return;
		}

		const stop = range?.stop ?? size - 1;
		const connection = new AbortController();
		res.once('close', () => connection.abort());
		try {
			let position = range?.start ?? 0;
			while (position <= stop && !res.destroyed) {
				const chunk = await nextBlock(position, stop);
				position += chunk.length;
				if (!res.destroyed && !res.write(chunk)) {
					await once(res, 'drain', { signal: connection.signal });
				}
				// Give the decoder time to close this request on a seek before reading ahead.
				await delay(4, undefined, { signal: connection.signal });
			}
			res.end();
		} catch {
			res.destroy();
		}
	});

	try {
		server.listen(0, '127.0.0.1');
		await once(server, 'listening', { signal: deadline });
		const address = server.address();
		if (!address || typeof address === 'string') {
			throw new Error('Unavailable video input');
		}
		return await decodeFrame(`http://127.0.0.1:${address.port}${path}`, deadline, file);
	} finally {
		server.close();
		server.closeAllConnections();
	}
}
