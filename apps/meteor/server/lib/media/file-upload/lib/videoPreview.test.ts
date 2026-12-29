import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

import { videoBlocks } from './videoFrame';
import { createVideoPreviewCache } from './videoPreview';

const file = { _id: 'video', _updatedAt: new Date(0), size: 1000, complete: true, type: 'video/mp4', store: 'GridFS:Uploads' };

describe('On-demand video previews', () => {
	it('combines concurrent requests, serializes distinct files, and reuses the disk cache after restart', async (t) => {
		const dir = await mkdtemp(join(tmpdir(), 'video-preview-'));
		t.after(() => rm(dir, { recursive: true, force: true }));
		const get = createVideoPreviewCache(dir);
		let active = 0;
		let peak = 0;
		const generate = sinon.spy(async () => {
			peak = Math.max(peak, ++active);
			await delay(10);
			active--;
			return Buffer.from('frame');
		});

		const replies = await Promise.all(Array.from({ length: 16 }, (_, i) => get({ ...file, _id: String(i % 4) }, generate)));
		expect(replies.every((reply) => reply?.toString() === 'frame')).to.be.true;
		expect(peak).to.equal(1);
		expect(generate.callCount).to.equal(4);
		const restart = createVideoPreviewCache(dir);
		expect((await restart({ ...file, _id: '0' }, generate))?.toString()).to.equal('frame');
		expect(generate.callCount).to.equal(4);
		await restart({ ...file, _id: '0', _updatedAt: new Date(1) }, generate);
		expect(generate.callCount).to.equal(5);
	});

	it('cancels the decoder only after the last viewer leaves, without penalizing retries', async (t) => {
		const dir = await mkdtemp(join(tmpdir(), 'video-preview-'));
		t.after(() => rm(dir, { recursive: true, force: true }));
		const get = createVideoPreviewCache(dir);
		const first = new AbortController();
		const last = new AbortController();
		const started = Promise.withResolvers<AbortSignal>();
		const generate = sinon.spy(async (signal: AbortSignal) => {
			started.resolve(signal);
			await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
			return Buffer.from('cancelled');
		});
		const a = get(file, generate, first.signal);
		const signal = await started.promise;
		const joined = Promise.withResolvers<void>();
		const register = last.signal.addEventListener.bind(last.signal);
		sinon.stub(last.signal, 'addEventListener').callsFake((...args) => {
			register(...args);
			joined.resolve();
		});
		const b = get(file, generate, last.signal);
		await joined.promise;
		first.abort();
		expect(signal.aborted).to.be.false;
		last.abort();
		expect(signal.aborted).to.be.true;
		expect(await Promise.all([a, b])).to.deep.equal([undefined, undefined]);
		expect(generate.calledOnce).to.be.true;
		const retry = sinon.stub().resolves(Buffer.from('retry'));
		expect((await get(file, retry))?.toString()).to.equal('retry');
		await get.remove(file._id);
		await get(file, retry);
		expect(retry.calledTwice).to.be.true;
	});

	it('drops abandoned jobs before starting the next decode', async (t) => {
		const dir = await mkdtemp(join(tmpdir(), 'video-preview-'));
		t.after(() => rm(dir, { recursive: true, force: true }));
		const get = createVideoPreviewCache(dir);
		const release = Promise.withResolvers<Buffer>();
		const started = Promise.withResolvers<void>();
		const running = get(file, () => {
			started.resolve();
			return release.promise;
		});
		await started.promise;
		const viewer = new AbortController();
		const decode = sinon.stub().resolves(Buffer.from('unneeded'));
		const waiting = get({ ...file, _id: 'waiting' }, decode, viewer.signal);
		await delay(10);
		viewer.abort();
		release.resolve(Buffer.from('ok'));
		expect(await waiting).to.be.undefined;
		expect((await running)?.toString()).to.equal('ok');
		expect(decode.called).to.be.false;
	});

	it('backs off after a failed decode and still processes other files', async (t) => {
		const dir = await mkdtemp(join(tmpdir(), 'video-preview-'));
		t.after(() => rm(dir, { recursive: true, force: true }));
		const get = createVideoPreviewCache(dir);
		const decode = sinon.stub().resolves(Buffer.from('frame'));
		decode.onFirstCall().rejects(new Error('Invalid video'));
		expect(await get(file, decode)).to.be.undefined;
		expect(await get(file, decode)).to.be.undefined;
		expect((await get({ ...file, _id: 'other' }, decode))?.toString()).to.equal('frame');
		expect(decode.callCount).to.equal(2);
	});

	it('shares bounded, inclusive reads across seeks and rejects reads over budget', async () => {
		const size = 255 * 1024;
		const read = sinon.spy(async (start: number, end: number) => Readable.from([Buffer.alloc(end - start + 1)]));
		const block = videoBlocks(size * 64 + 2, read, new AbortController().signal);
		const parts = await Promise.all([block(0, 5), block(size - 1, size), block(size * 64, size * 64 + 1)]);
		expect(parts.map(({ length }) => length)).to.deep.equal([6, 1, 2]);
		expect(read.callCount).to.equal(2);
		expect(read.calledWithExactly(0, size - 1)).to.be.true;
		expect(read.calledWithExactly(size * 64, size * 64 + 1)).to.be.true;
		for (let i = 1; i < 63; i++) {
			await block(i * size, i * size);
		}
		await expect(block(63 * size, 63 * size)).to.be.rejectedWith('read limit');
		expect(read.callCount).to.equal(64);
	});

	it('checks file access before cache hits and skips encrypted, incomplete and non-video uploads', async () => {
		const use = sinon.stub();
		const allowed = sinon.stub().resolves(false);
		const lookup = sinon.stub().resolves(file);
		const cached = sinon.stub().resolves(Buffer.from('webp'));
		proxyquire.noCallThru().load('./requests', {
			'meteor/webapp': { WebApp: { connectHandlers: { use } } },
			'@rocket.chat/models': { Uploads: { findOneById: lookup } },
			'./FileUpload': { FileUpload: { getPath: () => '/file-upload/', requestCanAccessFiles: allowed } },
			'./videoPreview': { getVideoPreview: cached },
			'../../../logger/system': { SystemLogger: {} },
		});

		const handler = use.getCalls().find(({ args }) => args[0] === '/video-preview')?.args[1];
		const res = { once: sinon.stub(), off: sinon.stub(), writeHead: sinon.stub(), setHeader: sinon.stub(), end: sinon.stub() };
		const req = { method: 'GET', url: '/video/clip.mp4' };
		await handler(req, res);
		expect(res.writeHead.calledWith(403)).to.be.true;
		expect(cached.called).to.be.false;
		allowed.resolves(true);
		await handler(req, res);
		expect(res.setHeader.calledWith('Content-Type', 'image/webp')).to.be.true;
		expect(res.setHeader.calledWith('Cache-Control', 'private, no-store')).to.be.true;
		for (const change of [{ encryption: {} }, { content: {} }, { complete: false }, { type: 'image/png' }]) {
			lookup.resolves({ ...file, ...change });
			await handler(req, res);
			expect(res.writeHead.lastCall.args[0]).to.equal(404);
		}
		expect(cached.calledOnce).to.be.true;
		lookup.resolves(file);
		cached.resolves('busy');
		await handler(req, res);
		expect(res.writeHead.lastCall.args[0]).to.equal(503);
		expect(res.setHeader.calledWith('Retry-After', '2')).to.be.true;
	});
});
