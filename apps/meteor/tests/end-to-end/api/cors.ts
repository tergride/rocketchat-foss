import { before, describe, it } from 'node:test';

import { expect } from 'chai';

import { getCredentials, request } from '../../data/api-data';
import { getSettingValueById, updateSetting } from '../../data/permissions.helper';

const getHash = () =>
	request
		.get('/')
		.expect(200)
		.expect('Content-Type', 'text/html; charset=utf-8')
		.then((res) => {
			const hashMatch = res.text.match(/meteor_runtime_config\.js\?hash=([^"']+)/);
			if (!hashMatch) throw new Error('Missing runtime config hash');
			return hashMatch[1];
		});

describe('[CORS]', () => {
	before((_t, done) => getCredentials(done));

	describe('[/meteor_runtime_config.js]', () => {
		it('should return 404 when hash is missing', async () => {
			await request.get('/meteor_runtime_config.js').expect(404);
		});

		it('should return 404 when hash is invalid', async () => {
			await request.get('/meteor_runtime_config.js').query({ hash: 'invalid_hash' }).expect(404);
		});

		it('should return runtime config when hash matches', async () => {
			// First get the root page to extract the hash
			const hash = await getHash();
			const siteUrl = await getSettingValueById('Site_Url');
			expect(siteUrl).to.be.a('string').and.not.to.equal('');

			// Now request with the extracted hash
			await request
				.get('/meteor_runtime_config.js')
				.query({ hash })
				.expect(200)
				.expect('Content-Type', 'application/javascript; charset=UTF-8')
				.expect((res) => {
					expect(res.text).to.include('__meteor_runtime_config__');
					expect(res.text).to.include(siteUrl);
				});
		});

		it('should return 404 when hash does not match', async () => {
			// First get the root page to extract the hash
			await request.get('/meteor_runtime_config.js').query({ hash: 'invalidHash' }).expect(404);
		});

		it('should update hash when ROOT_URL changes', async (t) => {
			const originalSiteUrl = await getSettingValueById('Site_Url');
			t.after(async () => {
				await updateSetting('Site_Url', originalSiteUrl);
			});
			const originalHash = await getHash();
			await updateSetting('Site_Url', 'http://new-url:3000');
			const newHash = await getHash();
			expect(newHash).to.not.equal(originalHash);
			// it should return if the new hash is valid
			await request
				.get('/meteor_runtime_config.js')
				.query({ hash: newHash })
				.expect(200)
				.expect('Content-Type', 'application/javascript; charset=UTF-8')
				.expect((res) => {
					expect(res.text).to.include('__meteor_runtime_config__');
					expect(res.text).to.include('http://new-url:3000');
				});
		});
	});
});
