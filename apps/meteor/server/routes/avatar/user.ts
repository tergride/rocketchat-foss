import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import type { IUser } from '@rocket.chat/apps-engine/definition/users';
import type { IIncomingMessage } from '@rocket.chat/core-typings';
import { Avatars, Users } from '@rocket.chat/models';
import { serverFetch as fetch } from '@rocket.chat/server-fetch';
import type { NextFunction } from 'connect';

import { serveSvgAvatarInRequestedFormat, wasFallbackModified, setCacheAndDispositionHeaders, serveAvatarFile } from './utils';
import { settings } from '../../settings';

const handleExternalProvider = async (
	externalProviderUrl: string,
	username: string,
	req: IIncomingMessage,
	res: ServerResponse,
): Promise<void> => {
	try {
		const response = await fetch(externalProviderUrl.replace('{username}', username), {
			ignoreSsrfValidation: false,
			allowList: settings.get<string>('SSRF_Allowlist'),
		});
		if (response.ok && response.body) {
			response.headers.forEach((value, key) => res.setHeader(key, value));
			await pipeline(response.body, res);
			return;
		}
		if (response.body instanceof Readable) {
			response.body.destroy();
		}
	} catch {
		if (res.destroyed || res.writableEnded) {
			return;
		}
		if (res.headersSent) {
			res.destroy();
			return;
		}
	}

	res.setHeader('Cache-Control', 'no-store');
	serveSvgAvatarInRequestedFormat({ nameOrUsername: username, req, res });
};

// request /avatar/@name forces returning the svg
export const userAvatarByUsername = async function (request: IncomingMessage, res: ServerResponse, next: NextFunction) {
	const req = request as IIncomingMessage;

	if (!req.url) {
		return;
	}

	// replace removes the query string
	const requestUsername = decodeURIComponent(req.url.slice(1).replace(/\?.*$/, ''));
	if (!requestUsername) {
		res.writeHead(404);
		res.end();
		return;
	}

	setCacheAndDispositionHeaders(req, res);

	const externalProviderUrl = settings.get<string>('Accounts_AvatarExternalProviderUrl');
	if (externalProviderUrl) {
		return handleExternalProvider(externalProviderUrl, requestUsername, req, res);
	}

	const file = await Avatars.findOneByName(requestUsername);
	if (file) {
		void serveAvatarFile(file, req, res, next);
		return;
	}

	// if still not found and starts with @, return SVG with username without @
	if (requestUsername[0] === '@') {
		serveSvgAvatarInRequestedFormat({
			nameOrUsername: requestUsername.slice(1),
			req,
			res,
			useAllInitials: settings.get('UI_Use_Name_Avatar'),
		});
		return;
	}

	// if still using "letters fallback"
	if (!wasFallbackModified(req.headers['if-modified-since'])) {
		res.writeHead(304);
		res.end();
		return;
	}

	// Use real name for SVG letters
	if (settings.get('UI_Use_Name_Avatar')) {
		const user = await Users.findOneByUsernameIgnoringCase(requestUsername, {
			projection: {
				name: 1,
			},
		});

		if (user?.name) {
			serveSvgAvatarInRequestedFormat({ nameOrUsername: user.name, req, res, useAllInitials: true });
			return;
		}
	}

	serveSvgAvatarInRequestedFormat({ nameOrUsername: requestUsername, req, res });
};

export const userAvatarById = async function (request: IncomingMessage, res: ServerResponse, next: NextFunction) {
	const req = request as IIncomingMessage;

	if (!req.url) {
		return;
	}

	// replace removes the query string
	const requestUserId = decodeURIComponent(req.url.slice(1).replace(/\?.*$/, ''));
	if (!requestUserId) {
		res.writeHead(404);
		res.end();
		return;
	}

	setCacheAndDispositionHeaders(req, res);

	const externalProviderUrl = settings.get<string>('Accounts_AvatarExternalProviderUrl');
	if (externalProviderUrl) {
		const user = await Users.findOneById<Pick<IUser, 'username'>>(requestUserId, { projection: { username: 1 } });

		if (!user?.username) {
			res.writeHead(404);
			res.end();
			return;
		}

		return handleExternalProvider(externalProviderUrl, user.username, req, res);
	}

	const file = await Avatars.findOneByUserId(requestUserId);
	if (file) {
		void serveAvatarFile(file, req, res, next);
		return;
	}

	if (!wasFallbackModified(req.headers['if-modified-since'])) {
		res.writeHead(304);
		res.end();
		return;
	}

	const user = await Users.findOneById<Pick<IUser, 'name' | 'username'>>(requestUserId, { projection: { username: 1, name: 1 } });
	if (!user?.username) {
		res.writeHead(404);
		res.end();
		return;
	}

	// Use real name for SVG letters
	if (settings.get('UI_Use_Name_Avatar') && user?.name) {
		serveSvgAvatarInRequestedFormat({ nameOrUsername: user.name, req, res, useAllInitials: true });
		return;
	}

	serveSvgAvatarInRequestedFormat({ nameOrUsername: user.username, req, res });
};
