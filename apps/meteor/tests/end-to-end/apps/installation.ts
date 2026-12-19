import { before, describe, it } from 'node:test';

import { credentials, getCredentials, request } from '../../data/api-data';
import { apps, installedApps } from '../../data/apps/apps-data';

describe('Apps installation in FOSS', () => {
	before((_t, done) => getCredentials(done));

	it('does not expose GET /api/apps/installed', async () => {
		await request.get(installedApps()).set(credentials).expect(404, '404 Not Found');
	});

	it('does not expose POST /api/apps', async () => {
		await request.post(apps()).set(credentials).send({}).expect(404, '404 Not Found');
	});
});
