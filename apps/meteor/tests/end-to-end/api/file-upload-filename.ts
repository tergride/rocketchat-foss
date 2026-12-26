import { after, before, describe, it } from 'node:test';

import type { IRoom } from '@rocket.chat/core-typings';
import { expect } from 'chai';

import { api, credentials, getCredentials, request } from '../../data/api-data';
import { createRoom, deleteRoom } from '../../data/rooms.helper';

describe('[File upload - missing filename]', () => {
	let roomId: IRoom['_id'];

	before((_t, done) => getCredentials(done));
	before(async () => {
		roomId = (await createRoom({ type: 'p', name: `upload-name-${Date.now()}` })).body.group._id;
	});

	after(async () => {
		if (roomId) await deleteRoom({ type: 'p', roomId });
	});

	const uploadUrl = (field: string) => (field === 'file' ? api(`rooms.media/${roomId}`) : api('emoji-custom.create'));

	for (const field of ['file', 'emoji']) {
		for (const parameter of ['', '; filename=""']) {
			it(`rejects ${field} with ${parameter ? 'an empty' : 'no'} filename`, async () => {
				// FormData would supply a default filename for a blob.
				const body = [
					'--upload',
					`Content-Disposition: form-data; name="${field}"${parameter}`,
					'Content-Type: application/octet-stream',
					'',
					'sample',
					'--upload--',
					'',
				].join('\r\n');
				const res = await request
					.post(uploadUrl(field))
					.set(credentials)
					.set('Content-Type', 'multipart/form-data; boundary=upload')
					.send(Buffer.from(body))
					.expect(400);

				expect(res.body).to.include({ success: false, errorType: 'error-invalid-name' });
			});
		}
	}
});
