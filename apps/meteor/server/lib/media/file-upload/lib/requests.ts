import type { IncomingMessage } from 'node:http';

import { Uploads } from '@rocket.chat/models';
import { WebApp } from 'meteor/webapp';

import { FileUpload } from './FileUpload';
import { videoFrame } from './videoFrame';
import { getVideoPreview } from './videoPreview';
import { SystemLogger } from '../../../logger/system';

const hasReplyWithRedirectUrlParam = (req: IncomingMessage) => {
	if (!req.url) {
		return false;
	}
	const [, params] = req.url.split('?');
	if (!params) {
		return false;
	}
	const searchParams = new URLSearchParams(params);
	const replyWithRedirectUrl = searchParams.get('replyWithRedirectUrl');
	return replyWithRedirectUrl === 'true' || replyWithRedirectUrl === '1';
};

WebApp.connectHandlers.use(FileUpload.getPath(), async (req, res, next) => {
	const match = /^\/([^/]+)\/(.*)/.exec(req.url || '');

	if (match?.[1]) {
		const file = await Uploads.findOneById(match[1]);

		if (file) {
			if (!(await FileUpload.requestCanAccessFiles(req, file))) {
				res.writeHead(403);
				res.end();
				return;
			}

			if (hasReplyWithRedirectUrlParam(req)) {
				if (!file.store) {
					res.writeHead(404);
					res.end();
					return;
				}
				const store = FileUpload.getStoreByName(file.store);
				let url: string | false = false;
				let expiryTimespan: number | null = null;
				try {
					url = await store.getStore().getRedirectURL(file, false);
					expiryTimespan = await store.getStore().getUrlExpiryTimeSpan();
				} catch (err) {
					SystemLogger.debug({ err });
				}
				return FileUpload.respondWithRedirectUrlInfo(url, file, req, res, expiryTimespan);
			}

			res.setHeader('Content-Security-Policy', "default-src 'none'");
			res.setHeader('Cache-Control', 'max-age=31536000');
			await FileUpload.get(file, req, res, next);
			return;
		}
	}

	res.writeHead(404);
	res.end();
});

WebApp.connectHandlers.use('/video-preview', async (req, res) => {
	res.setHeader('Cache-Control', 'private, no-store');
	res.setHeader('X-Content-Type-Options', 'nosniff');
	res.setHeader('Content-Security-Policy', "default-src 'none'");
	const id = /^\/([^/?]+)\//.exec(req.url || '')?.[1];
	const file = req.method === 'GET' && id ? await Uploads.findOneById(id) : undefined;
	if (
		!file?.complete ||
		!file.type?.startsWith('video/') ||
		!file.size ||
		!Number.isSafeInteger(file.size) ||
		file.size < 0 ||
		file.encryption ||
		file.content ||
		file.federation ||
		(file.store !== 'GridFS:Uploads' && file.store !== 'FileSystem:Uploads')
	) {
		res.writeHead(404);
		res.end();
		return;
	}

	if (!(await FileUpload.requestCanAccessFiles(req, file))) {
		res.writeHead(403);
		res.end();
		return;
	}

	if (res.destroyed) {
		return;
	}
	const controller = new AbortController();
	const disconnect = () => controller.abort();
	res.once('close', disconnect);
	const preview = await getVideoPreview(
		file,
		(signal) => {
			const store = FileUpload.getStoreByName(file.store).getStore();
			return videoFrame(file, (start, end) => store.getReadStream(file._id, file, { start, end }), signal);
		},
		controller.signal,
	);
	res.off('close', disconnect);
	if (res.destroyed) {
		return;
	}
	if (preview === 'busy') {
		res.setHeader('Retry-After', '2');
		res.writeHead(503);
		res.end();
		return;
	}
	if (!preview) {
		res.writeHead(404);
		res.end();
		return;
	}
	res.setHeader('Content-Type', 'image/webp');
	res.setHeader('Content-Length', preview.length);
	res.end(preview);
});
