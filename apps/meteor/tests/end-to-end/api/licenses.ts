import { before, describe, it } from 'node:test';

import { api, credentials, getCredentials, request } from '../../data/api-data';

describe('licenses in FOSS', () => {
	before((_t, done) => getCredentials(done));

	it('does not expose GET licenses.info', async () => {
		await request.get(api('licenses.info')).set(credentials).expect(404, '404 Not Found');
	});

	for (const endpoint of ['licenses.add', 'licenses.validate'] as const) {
		it(`does not expose POST ${endpoint}`, async () => {
			await request.post(api(endpoint)).set(credentials).send({}).expect(404, '404 Not Found');
		});
	}
});
