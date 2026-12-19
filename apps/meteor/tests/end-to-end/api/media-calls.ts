import { before, describe, it } from 'node:test';

import { api, credentials, getCredentials, request } from '../../data/api-data';

describe('media-calls in FOSS', () => {
	before((_t, done) => getCredentials(done));

	for (const endpoint of ['media-calls.info', 'media-calls.state', 'media-calls.stateSignals'] as const) {
		it(`does not expose GET ${endpoint}`, async () => {
			await request.get(api(endpoint)).set(credentials).expect(404, '404 Not Found');
		});
	}

	it('does not expose POST media-calls.answer', async () => {
		await request.post(api('media-calls.answer')).set(credentials).send({}).expect(404, '404 Not Found');
	});
});
