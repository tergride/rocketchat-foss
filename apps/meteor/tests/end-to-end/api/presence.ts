import { after, before, describe, it } from 'node:test';

import { expect } from 'chai';
import type { Response } from 'supertest';

import { getCredentials, api, request, credentials } from '../../data/api-data';
import { getSettingValueById, updatePermission, updateSetting } from '../../data/permissions.helper';
import { connectPresence } from '../../data/presence.helper';
import { retry } from '../../data/retry';
import { password } from '../../data/user';
import { createUser, deleteUser, login } from '../../data/users.helper';

describe('[Presence]', () => {
	let createdUser: any;

	before((_t, done) => getCredentials(done));

	let unauthorizedUserCredentials: any;
	before(async () => {
		createdUser = await createUser();
		unauthorizedUserCredentials = await login(createdUser.username, password);
	});

	after(() => Promise.all([updatePermission('manage-user-status', ['admin']), deleteUser(createdUser)]));

	describe('[/presence.getConnections]', () => {
		it('should throw an error if not authenticated', async () => {
			await request
				.get(api('presence.getConnections'))
				.expect('Content-Type', 'application/json')
				.expect(401)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', false);
					expect(res.body).to.have.property('error', 'You must be logged in to do this.');
				});
		});

		it('should throw an error if user is unauthorized', async () => {
			await request
				.get(api('presence.getConnections'))
				.set(unauthorizedUserCredentials)
				.expect('Content-Type', 'application/json')
				.expect(403)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', false);
					expect(res.body).to.have.property('error');
				});
		});

		it("should throw an error if doesn't have required permission", async () => {
			await updatePermission('manage-user-status', []);

			await request
				.get(api('presence.getConnections'))
				.set(unauthorizedUserCredentials)
				.expect('Content-Type', 'application/json')
				.expect(403)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', false);
					expect(res.body).to.have.property('error');
				});

			await updatePermission('manage-user-status', ['admin']);
		});

		it('reports the current and peak DDP connection counts', async (t) => {
			const connections = () =>
				request.get(api('presence.getConnections')).set(credentials).expect('Content-Type', 'application/json').expect(200);
			const { body: initial } = await connections();
			await connectPresence(t, unauthorizedUserCredentials);
			const { body } = await connections();
			expect(body.success).to.equal(true);
			expect(body.current).to.equal(initial.current + 1);
			expect(body.max).to.equal(Math.max(initial.max, body.current));
		});
	});

	describe('[/presence.enableBroadcast]', () => {
		it('should throw an error if not authenticated', async () => {
			await request
				.post(api('presence.enableBroadcast'))
				.expect('Content-Type', 'application/json')
				.expect(401)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', false);
					expect(res.body).to.have.property('error', 'You must be logged in to do this.');
				});
		});

		it('should throw an error if user is unauthorized', async () => {
			await request
				.post(api('presence.enableBroadcast'))
				.set(unauthorizedUserCredentials)
				.expect('Content-Type', 'application/json')
				.expect(403)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', false);
					expect(res.body).to.have.property('error');
				});
		});

		it("should throw an error if doesn't have required permission", async () => {
			await updatePermission('manage-user-status', []);

			await request
				.post(api('presence.enableBroadcast'))
				.set(unauthorizedUserCredentials)
				.expect('Content-Type', 'application/json')
				.expect(403)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', false);
					expect(res.body).to.have.property('error');
				});

			await updatePermission('manage-user-status', ['admin']);
		});

		const settingId = 'Troubleshoot_Disable_Presence_Broadcast';

		it('does not let a status manager override the troubleshooting setting without permission', async (t) => {
			const previous = await getSettingValueById(settingId);
			t.after(async () => {
				await updatePermission('manage-user-status', ['admin']);
				await updateSetting(settingId, previous);
			});

			await updateSetting(settingId, true);
			await updatePermission('manage-user-status', ['admin', 'user']);
			await request.get(api('presence.getConnections')).set(unauthorizedUserCredentials).expect(200);
			await request.post(api('presence.enableBroadcast')).set(unauthorizedUserCredentials).expect(403);
			expect(await getSettingValueById(settingId)).to.equal(true);
		});

		it('keeps the public flag and presence results in sync with both ways of enabling broadcast', async (t) => {
			const previous = await getSettingValueById(settingId);
			t.after(async () => {
				await updateSetting(settingId, previous);
			});
			await connectPresence(t, unauthorizedUserCredentials);

			const expectBroadcastDisabled = (disabled: boolean) =>
				retry(
					'wait for settings notifications to reach presence clients',
					async () => {
						const _id = 'Presence_broadcast_disabled';
						const { body } = await request.get(api('settings.public')).query({ _id }).expect(200);
						expect(body.settings).to.have.lengthOf(1);
						expect(body.settings[0]).to.include({ _id, value: disabled });

						const result = await request.get(api('users.presence')).set(credentials).query({ ids: createdUser._id }).expect(200);
						expect(result.body.users).to.have.lengthOf(disabled ? 0 : 1);
						if (!disabled) {
							expect(result.body.users[0]).to.include({ _id: createdUser._id, status: 'online' });
						}
					},
					{ retries: 20, delayMs: 50 },
				);

			await updateSetting(settingId, true);
			await expectBroadcastDisabled(true);
			await updateSetting(settingId, false);
			await expectBroadcastDisabled(false);
			await updateSetting(settingId, true);
			await expectBroadcastDisabled(true);

			await request.post(api('presence.enableBroadcast')).set(credentials).expect(200);
			expect(await getSettingValueById(settingId)).to.equal(false);
			await expectBroadcastDisabled(false);
		});

		it('should return success', async () => {
			await request
				.post(api('presence.enableBroadcast'))
				.set(credentials)
				.expect('Content-Type', 'application/json')
				.expect(200)
				.expect((res: Response) => {
					expect(res.body).to.have.property('success', true);
				});
		});
	});
});
