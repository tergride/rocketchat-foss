import type * as http from 'node:http';
import stream from 'node:stream';
import { buffer } from 'node:stream/consumers';
import zlib from 'node:zlib';

import type { IUpload } from '@rocket.chat/core-typings';

import { forceDownload, getContentDisposition } from './helper';
import { UploadFS } from '../../../../ufs';
import type { GridFSStore } from '../../../../ufs/ufs-gridfs';
import { FileUploadClass, FileUpload } from '../lib/FileUpload';
import { getFileRange, setRangeHeaders } from '../lib/ranges';
import { createVideoReader } from '../lib/videoPlayback';

const defaultChunkSize = 255 * 1024;

async function* readBlocks(
	store: GridFSStore,
	fileId: string,
	file: IUpload,
	start: number,
	stop: number,
	res: http.ServerResponse,
	playback: boolean,
) {
	const chunkSize = await store.getReadChunkSize(fileId);
	const read = async (from: number, to: number) => {
		const data = await buffer(await store.getReadStream(fileId, file, { start: from, end: to }));
		if (data.length !== to - from + 1) {
			throw new Error('Unexpected GridFS block size');
		}
		return data;
	};
	const next = file.type?.startsWith('video/') ? createVideoReader(file, read, () => res.destroyed, playback) : read;

	// First read one chunk so a seek or abort costs little. Then amortize driver metadata reads.
	const group = Math.max(1, Math.floor((2 * defaultChunkSize) / chunkSize));
	let count = 1;
	while (start <= stop && !res.destroyed) {
		const end = Math.min(stop, start - (start % chunkSize) + count * chunkSize - 1);
		const data = await next(start, end);
		if (!data || res.destroyed) {
			return;
		}
		yield data;
		start = end + 1;
		count = group;
		if (start <= stop && res.writableNeedDrain && !res.destroyed) {
			await new Promise<void>((resolve) => {
				const resume = () => {
					res.off('close', resume);
					res.off('drain', resume);
					resolve();
				};
				res.once('close', resume);
				res.once('drain', resume);
			});
		}
	}
}

const readFromGridFS = async function (
	storeName: string | undefined,
	fileId: string,
	file: IUpload,
	req: http.IncomingMessage,
	res: http.ServerResponse,
) {
	if (!storeName || res.destroyed) {
		return;
	}

	res.setHeader('Accept-Ranges', 'bytes');
	const range = getFileRange(file, req);
	if (range) {
		setRangeHeaders(range, file, res);
		if (range.outOfRange) {
			return;
		}
	}

	if (req.method === 'HEAD') {
		res.end();
		return;
	}

	const store = UploadFS.getStore(storeName) as GridFSStore;
	const start = range?.start ?? 0;
	const stop = range?.stop ?? (file.size || 0) - 1;
	const playback = Boolean(file.type?.startsWith('video/') && (range || req.headers['sec-fetch-dest'] === 'video') && !forceDownload(req));
	const rs =
		(range || file.type?.startsWith('video/')) && stop - start + 1 > defaultChunkSize
			? stream.Readable.from(readBlocks(store, fileId, file, start, stop, res, playback), { objectMode: false, highWaterMark: 0 })
			: await store.getReadStream(fileId, file, range ? { start, end: stop } : undefined);
	if (res.destroyed) {
		rs.destroy();
		return;
	}
	const ws = new stream.PassThrough();

	res.once('close', () => {
		rs.destroy();
		ws.destroy();
	});

	[rs, ws].forEach((stream) =>
		stream.on('error', (err) => {
			store.onReadError.call(store, err, fileId, file);
			res.end();
		}),
	);

	store.transformRead(rs, ws, fileId, file, req);

	if (range) {
		ws.pipe(res);
		return;
	}

	const accept: string =
		(Array.isArray(req.headers['accept-encoding']) ? req.headers['accept-encoding'][0] : req.headers['accept-encoding']) || '';

	// Compress data using gzip
	if (accept.match(/\bgzip\b/)) {
		res.setHeader('Content-Encoding', 'gzip');
		res.removeHeader('Content-Length');
		res.writeHead(200);
		ws.pipe(zlib.createGzip()).pipe(res);
		return;
	}

	// Compress data using deflate
	if (accept.match(/\bdeflate\b/)) {
		res.setHeader('Content-Encoding', 'deflate');
		res.removeHeader('Content-Length');
		res.writeHead(200);
		ws.pipe(zlib.createDeflate()).pipe(res);
		return;
	}

	res.writeHead(200);
	ws.pipe(res);
};

const copyFromGridFS = async function (storeName: string | undefined, fileId: string, file: IUpload, out: stream.Writable) {
	if (!storeName) {
		return;
	}

	const store = UploadFS.getStore(storeName);
	const rs = await store.getReadStream(fileId, file);

	[rs, out].forEach((stream) =>
		stream.on('error', (err) => {
			store.onReadError.call(store, err, fileId, file);
			out.end();
		}),
	);

	rs.pipe(out);
};

FileUpload.configureUploadsStore('GridFS', 'GridFS:Uploads', {
	collectionName: 'rocketchat_uploads',
});

FileUpload.configureUploadsStore('GridFS', 'GridFS:UserDataFiles', {
	collectionName: 'rocketchat_userDataFiles',
});

FileUpload.configureUploadsStore('GridFS', 'GridFS:Avatars', {
	collectionName: 'rocketchat_avatars',
});

new FileUploadClass({
	name: 'GridFS:Uploads',

	async get(file, req, res) {
		file = FileUpload.addExtensionTo(file);

		res.setHeader('Content-Disposition', `${getContentDisposition(req)}; filename*=UTF-8''${encodeURIComponent(file.name || '')}`);
		if (file.uploadedAt) {
			res.setHeader('Last-Modified', file.uploadedAt.toUTCString());
		}
		res.setHeader('Content-Type', file.type || 'application/octet-stream');
		res.setHeader('Content-Length', file.size || 0);

		await readFromGridFS(file.store, file._id, file, req, res);
	},

	async copy(file, out) {
		await copyFromGridFS(file.store, file._id, file, out);
	},
});

new FileUploadClass({
	name: 'GridFS:UserDataFiles',

	async get(file, req, res) {
		file = FileUpload.addExtensionTo(file);

		res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.name || '')}`);
		if (file.uploadedAt) {
			res.setHeader('Last-Modified', file.uploadedAt.toUTCString());
		}
		res.setHeader('Content-Type', file.type || '');
		res.setHeader('Content-Length', file.size || 0);

		await readFromGridFS(file.store, file._id, file, req, res);
	},

	async copy(file, out) {
		await copyFromGridFS(file.store, file._id, file, out);
	},
});

new FileUploadClass({
	name: 'GridFS:Avatars',

	async get(file, req, res) {
		file = FileUpload.addExtensionTo(file);

		await readFromGridFS(file.store, file._id, file, req, res);
	},

	async copy(file, out) {
		await copyFromGridFS(file.store, file._id, file, out);
	},
});
