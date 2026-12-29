import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { IUpload } from '@rocket.chat/core-typings';

const queueLimit = 24;
const failureDelay = 5 * 60 * 1000;

async function savePreview(directory: string, destination: string, data: Buffer) {
	// Limit each of 256 hash directories independently to avoid scanning the whole cache.
	const names = (await readdir(directory)).filter((name) => /^[a-f0-9]{64}\.webp$/.test(name));
	if (names.length >= 16) {
		const entries = await Promise.all(names.map(async (name) => ({ name, time: (await stat(join(directory, name))).mtimeMs })));
		entries.sort((a, b) => a.time - b.time);
		for (const { name } of entries.slice(0, entries.length - 15)) {
			await unlink(join(directory, name));
		}
	}
	const temp = join(directory, `${randomUUID()}.tmp`);
	try {
		await writeFile(temp, data, { mode: 0o600, flag: 'wx' });
		await rename(temp, destination);
	} finally {
		await unlink(temp).catch(() => undefined);
	}
}

type Preview = Buffer | 'busy' | undefined;
type Job = {
	controller: AbortController;
	viewers: number;
	result: PromiseWithResolvers<Preview>;
	run: () => Promise<Preview>;
};

function prefix(id: string) {
	return createHash('sha256').update(id).digest('hex').slice(0, 32);
}

export function createVideoPreviewCache(root: string) {
	const pending = new Map<string, Job>();
	const failures = new Map<string, number>();
	let running = false;

	// Removing a queued job frees its slot immediately, even while the decoder is busy.
	async function drain() {
		if (running) {
			return;
		}
		running = true;
		try {
			for (const [key, job] of pending) {
				job.result.resolve(await job.run());
				if (pending.get(key) === job) {
					pending.delete(key);
				}
			}
		} finally {
			running = false;
		}
	}

	function cancel(key: string, job: Job) {
		if (pending.get(key) === job) {
			pending.delete(key);
			job.controller.abort();
			job.result.resolve(undefined);
		}
	}

	async function get(file: IUpload, generate: (signal: AbortSignal) => Promise<Buffer>, signal?: AbortSignal): Promise<Preview> {
		const version = createHash('sha256')
			.update(JSON.stringify([file.store, file.size, file._updatedAt, file.hashes?.sha256]))
			.digest('hex');
		const key = prefix(file._id) + version.slice(0, 32);
		const directory = join(root, key.slice(0, 2));
		const destination = join(directory, `${key}.webp`);
		const cached = await readFile(destination).catch(() => undefined);
		if (signal?.aborted) {
			return;
		}
		if (cached) {
			return cached;
		}
		const now = Date.now();
		if ((failures.get(key) ?? 0) > now) {
			return;
		}

		let job = pending.get(key);
		if (!job) {
			if (pending.size >= queueLimit) {
				return 'busy';
			}
			const controller = new AbortController();
			job = {
				controller,
				viewers: 0,
				result: Promise.withResolvers<Preview>(),
				async run() {
					try {
						if (Date.now() - now > 15000) {
							return 'busy';
						}
						await mkdir(directory, { recursive: true, mode: 0o700 });
						controller.signal.throwIfAborted();
						const data = await generate(controller.signal);
						controller.signal.throwIfAborted();
						await savePreview(directory, destination, data);
						if (controller.signal.aborted) {
							await unlink(destination).catch(() => undefined);
							return undefined;
						}
						return data;
					} catch {
						if (!controller.signal.aborted) {
							for (const [id, until] of failures) {
								if (until <= Date.now() || failures.size >= 1024) {
									failures.delete(id);
								}
							}
							failures.set(key, Date.now() + failureDelay);
						}
						return undefined;
					}
				},
			};
			pending.set(key, job);
		}

		const current = job;
		current.viewers++;
		const leave = () => {
			if (--current.viewers === 0) {
				cancel(key, current);
			}
		};
		signal?.addEventListener('abort', leave, { once: true });
		void drain();
		try {
			return await current.result.promise;
		} finally {
			signal?.removeEventListener('abort', leave);
		}
	}

	async function remove(id: string) {
		const start = prefix(id);
		for (const [key, job] of pending) {
			if (key.startsWith(start)) {
				cancel(key, job);
			}
		}
		const directory = join(root, start.slice(0, 2));
		const names = await readdir(directory).catch(() => []);
		await Promise.all(
			names
				.filter((name) => name.startsWith(start) && /^[a-f0-9]{64}\.webp$/.test(name))
				.map((name) => unlink(join(directory, name)).catch(() => undefined)),
		);
	}

	return Object.assign(get, { remove });
}

export const getVideoPreview = createVideoPreviewCache('/app/uploads/.video-previews');
