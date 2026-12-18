import { before, describe, it } from 'node:test';

import { credentials, getCredentials, request } from '../../data/api-data';

describe('FOSS API', () => {
	before((_t, done) => getCredentials(done));

	for (const path of [
		'abac/attributes',
		'audit/rooms.members',
		'canned-responses',
		'engagement-dashboard/channels/list',
		'livechat/monitors',
		'livechat/tags',
		'livechat/units',
		'sessions/list.all',
	]) {
		it(`should not expose GET /api/v1/${path}`, async () => {
			await request.get(`/api/v1/${path}`).set(credentials).expect(404);
		});
	}
});
