import { once } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import { buffer, text } from 'node:stream/consumers';
import { describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

import { createVideoReader } from '../lib/videoPlayback';

const findOne = sinon.stub().resolves({ chunkSize: 255 * 1024 });
const openDownloadStream = sinon.stub();
const FileUploadClass = sinon.stub();
const { GridFSStore } = proxyquire.noCallThru().load('../../../../ufs/ufs-gridfs', {
	'./ufs': {
		UploadFS: {
			store: {},
			Store: class {
				transformRead(input: PassThrough, output: PassThrough) {
					input.pipe(output);
				}
			},
		},
	},
	'../database/utils': { db: { collection: () => ({ findOne }) }, GridFSBucket: sinon.stub().returns({ openDownloadStream }) },
});
const store = new GridFSStore({ name: 'GridFS:Uploads' });

proxyquire.noCallThru().load('./GridFS', {
	'./helper': { getContentDisposition: () => 'inline', forceDownload: () => false },
	'../../../../ufs': { UploadFS: { getStore: () => store } },
	'../lib/FileUpload': {
		FileUploadClass,
		FileUpload: { configureUploadsStore: sinon.stub(), addExtensionTo: sinon.stub().returnsArg(0) },
	},
});

async function request(range: string | undefined, size = 1000, read?: (start: number, end: number) => Readable, method = 'GET') {
	const source = Object.assign(new PassThrough(), { abort: sinon.stub().resolves() });
	openDownloadStream.reset();
	openDownloadStream.callsFake((_id: string, { start, end }: { start: number; end: number }) => (read ? read(start, end) : source));
	const headers = new Map<string, string>();
	const res = Object.assign(new PassThrough(), {
		statusCode: 200,
		setHeader: (name: string, value: string | number) => headers.set(name, String(value)),
		removeHeader: (name: string) => headers.delete(name),
		writeHead: (status: number) => {
			res.statusCode = status;
		},
	});
	const file = { _id: 'video', store: 'GridFS:Uploads', type: 'video/mp4', size };
	await FileUploadClass.firstCall.args[0].get(file, { method, headers: { range, 'accept-encoding': 'gzip' } }, res);
	return { source, res, headers };
}

describe('GridFS range downloads', () => {
	for (const [range, start, end] of [
		['bytes=0-0', 0, 1],
		['bytes=500-503', 500, 504],
		['bytes=-4', 996, 1000],
		['bytes=999-', 999, 1000],
	] as const) {
		it(`reads only ${range} with an exclusive GridFS end`, async () => {
			const { source, res, headers } = await request(range);
			expect(openDownloadStream.calledOnceWithExactly('video', { start, end })).to.be.true;
			expect(res.statusCode).to.equal(206);
			expect(headers.get('Content-Range')).to.equal(`bytes ${start}-${end - 1}/1000`);
			expect(headers.get('Content-Length')).to.equal(String(end - start));
			expect(headers.has('Content-Encoding')).to.be.false;

			const body = 'x'.repeat(end - start);
			source.end(body);
			expect(await text(res)).to.equal(body);
			expect(source.abort.called).to.be.false;
		});
	}

	it('does not open GridFS for HEAD, including partial and unsatisfiable ranges', async () => {
		findOne.resetHistory();
		for (const [range, status] of [
			[undefined, 200],
			['bytes=20-', 206],
			['bytes=2000000-', 416],
		] as const) {
			const { res, headers } = await request(range, 1000000, undefined, 'HEAD');
			expect(res.statusCode).to.equal(status);
			expect(await text(res)).to.equal('');
			if (status !== 416) {
				expect(headers.get('Content-Length')).to.equal(status === 206 ? '999980' : '1000000');
			}
			expect(openDownloadStream.called).to.be.false;
		}
		expect(findOne.called).to.be.false;
	});

	it('aligns reads to the chunk size of each stored file', async () => {
		const block = 256 * 1024;
		findOne.onCall(findOne.callCount).resolves({ chunkSize: block });
		const { res } = await request('bytes=10-', 2 * block, (start, end) => Readable.from([Buffer.alloc(end - start)]));
		expect((await buffer(res)).length).to.equal(2 * block - 10);
		expect(openDownloadStream.args).to.deep.equal([
			['video', { start: 10, end: block }],
			['video', { start: block, end: 2 * block }],
		]);
	});

	it('shares identical versioned reads only, skips closed responses and retries failed reads', async () => {
		const file = { _id: 'video', _updatedAt: new Date(1), store: 'GridFS:Uploads', complete: true, size: 1000000 };
		const read = sinon.stub().resolves(Buffer.from('ok'));
		const reader = (time = 1, closed = false) => createVideoReader({ ...file, _updatedAt: new Date(time) }, read, () => closed, true);
		const result = await Promise.all([reader()(0, 1), reader()(0, 1), reader(2)(0, 1), reader(1, true)(0, 1)]);
		expect(read.calledTwice).to.be.true;
		expect(result[3]).to.be.undefined;
		read.onCall(2).rejects(new Error('unavailable'));
		await expect(reader()(2, 3)).to.be.rejectedWith('unavailable');
		expect((await reader()(2, 3))?.toString()).to.equal('ok');
		expect(read.callCount).to.equal(4);
	});

	it('rejects unsatisfiable ranges before opening GridFS', async () => {
		const { res, headers } = await request('bytes=1000-');
		expect(res.statusCode).to.equal(416);
		expect(headers.get('Content-Range')).to.equal('bytes */1000');
		expect(await text(res)).to.equal('');
		expect(openDownloadStream.called).to.be.false;
	});

	it('assembles a long seek without overlapping reads or fetching beyond the last byte', async () => {
		const block = 255 * 1024;
		const data = Buffer.alloc(3 * block);
		data.fill(1, block, 2 * block);
		data.fill(2, 2 * block);
		const start = block - 2;
		const end = 2 * block + 7;
		const { res } = await request(`bytes=${start}-${end}`, data.length, (from, to) => Readable.from([data.subarray(from, to)]));
		expect(await buffer(res)).to.deep.equal(data.subarray(start, end + 1));
		expect(openDownloadStream.args).to.deep.equal([
			['video', { start, end: block }],
			['video', { start: block, end: end + 1 }],
		]);
	});

	it('finishes only the current block when a viewer leaves during a pending read', async () => {
		const block = 255 * 1024;
		const pending = new PassThrough();
		const opened = once(pending, 'opened');
		const { res } = await request('bytes=0-', 128 * 1024 * 1024, () => {
			pending.emit('opened');
			return pending;
		});
		await opened;
		const closed = once(pending, 'close');
		res.destroy();
		pending.end(Buffer.alloc(block));
		await closed;
		expect(openDownloadStream.calledOnceWithExactly('video', { start: 0, end: block })).to.be.true;
	});

	it('does not open a second block when the HTTP client stops accepting data', async () => {
		const block = 255 * 1024;
		const { res } = await request('bytes=0-', 8 * block, () => Readable.from([Buffer.alloc(block)]));
		await once(res, 'readable');
		await delay(60);
		res.destroy();
		expect(openDownloadStream.callCount).to.equal(1);
	});

	it('closes the GridFS cursor when the client disconnects', async () => {
		const { source, res } = await request('bytes=100-');
		const closed = once(source, 'close');
		res.destroy();
		await closed;
		expect(source.abort.calledOnce).to.be.true;
	});
});
