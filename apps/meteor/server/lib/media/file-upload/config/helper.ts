import type http from 'node:http';

import { getUrlQuery } from '../../../utils/getUrlQuery';

export const forceDownload = (req: http.IncomingMessage): boolean => {
	const query = getUrlQuery(req.url);

	const forceDownload = typeof query.download !== 'undefined';
	if (forceDownload) {
		return true;
	}

	return query.contentDisposition === 'attachment';
};

export const getContentDisposition = (req: http.IncomingMessage): string => {
	const query = getUrlQuery(req.url);
	if (query.contentDisposition === 'inline') {
		return 'inline';
	}
	return 'attachment';
};
