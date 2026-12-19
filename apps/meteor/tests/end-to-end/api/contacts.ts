import { before, describe, it } from 'node:test';

import { api, credentials, getCredentials, request } from '../../data/api-data';

describe('contacts in FOSS', () => {
	before((_t, done) => getCredentials(done));

	for (const endpoint of ['contacts.list', 'contacts.info'] as const) {
		it(`does not expose GET ${endpoint}`, async () => {
			await request.get(api(endpoint)).set(credentials).expect(404, '404 Not Found');
		});
	}

	for (const endpoint of ['contacts.create', 'contacts.update', 'contacts.favorite', 'contacts.delete'] as const) {
		it(`does not expose POST ${endpoint}`, async () => {
			await request.post(api(endpoint)).set(credentials).send({}).expect(404, '404 Not Found');
		});
	}
});
