import { after, before, describe, it } from 'node:test';

import type { Credentials } from '@rocket.chat/api-client';
import type { ILivechatAgent, ILivechatBusinessHour } from '@rocket.chat/core-typings';
import { LivechatBusinessHourBehaviors, LivechatBusinessHourTypes, ILivechatAgentStatus } from '@rocket.chat/core-typings';
import { expect } from 'chai';

import { sleep } from '../../../lib/utils/sleep';
import { getCredentials, api, request, credentials } from '../../data/api-data';
import { getDefaultBusinessHour, saveBusinessHour, openOrCloseBusinessHour, getWorkHours } from '../../data/livechat/businessHours';
import { createAgent, createManager, disconnectAgents, makeAgentAvailable } from '../../data/livechat/rooms';
import { removeAgent } from '../../data/livechat/users';
import { removePermissionFromAllRoles, restorePermissionToRoles, updateSetting, updateEESetting } from '../../data/permissions.helper';
import { connectPresence } from '../../data/presence.helper';
import { retry } from '../../data/retry';
import { password } from '../../data/user';
import type { TestUser } from '../../data/users.helper';
import { setUserActiveStatus, createUser, deleteUser, getMe, getUserByUsername, login } from '../../data/users.helper';

describe('LIVECHAT - business hours', () => {
	before((_t, done) => getCredentials(done));
	after(disconnectAgents);

	before(async () => {
		await updateSetting('Livechat_enabled', true);
		await updateSetting('Livechat_enable_business_hours', true);
		await updateSetting('Omnichannel_enable_department_removal', true);
		await createAgent();
	});

	after(async () => {
		await updateSetting('Omnichannel_enable_department_removal', false);
	});

	describe('[CE] livechat/business-hour', () => {
		let defaultBusinessHour: ILivechatBusinessHour;

		before(async () => {
			defaultBusinessHour = await getDefaultBusinessHour();
		});

		after(async () => {
			await saveBusinessHour(defaultBusinessHour, getWorkHours(), 'America/Sao_Paulo');
		});

		it('should fail when user doesnt have view-livechat-business-hours permission', async () => {
			await removePermissionFromAllRoles('view-livechat-business-hours');
			const response = await request.get(api('livechat/business-hour')).set(credentials).expect(403);
			expect(response.body.success).to.be.false;

			await restorePermissionToRoles('view-livechat-business-hours');
		});
		it('should fail when business hour type is not a valid BH type', async () => {
			const response = await request.get(api('livechat/business-hour')).set(credentials).query({ type: 'invalid' }).expect(200);
			expect(response.body.success).to.be.true;
			expect(response.body.businessHour).to.be.null;
		});
		it('should return a business hour of type default', async () => {
			const response = await request.get(api('livechat/business-hour')).set(credentials).query({ type: 'default' }).expect(200);
			expect(response.body.success).to.be.true;
			expect(response.body.businessHour).to.be.an('object');
			expect(response.body.businessHour._id).to.be.a('string');
			expect(response.body.businessHour.workHours).to.be.an('array');
			expect(response.body.businessHour.workHours[0]).to.be.an('object');
			expect(response.body.businessHour.workHours[0].day)
				.to.be.an('string')
				.that.is.oneOf(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
			expect(response.body.businessHour.workHours[0].start).to.be.an('object');
			expect(response.body.businessHour.workHours[0].finish).to.be.an('object');
			expect(response.body.businessHour.workHours[0].open).to.be.a('boolean');
			expect(response.body.businessHour.timezone).to.be.an('object').that.has.property('name').that.is.an('string');
		});
		it('should not allow a user to be available if BH are closed', async () => {
			await saveBusinessHour(defaultBusinessHour, [{ day: 'Monday', open: true, start: '00:00', finish: '00:01' }], 'America/Sao_Paulo');

			const { body } = await request.post(api('livechat/agent.status')).set(credentials).send({ status: 'available' }).expect(400);

			expect(body).to.have.property('success', false);
			expect(body.error).to.be.equal('error-business-hours-are-closed');
		});
		it('should allow a user to be available if BH are open', async () => {
			await saveBusinessHour(defaultBusinessHour, getWorkHours(), 'America/Sao_Paulo');

			const { body } = await makeAgentAvailable(credentials);

			expect(body).to.have.property('success', true);
		});
		it('should save a default business hour with proper timezone settings', async () => {
			await saveBusinessHour(defaultBusinessHour, getWorkHours(), 'Asia/Kolkata');

			const { body } = await request
				.get(api('livechat/business-hour'))
				.set(credentials)
				.query({ type: LivechatBusinessHourTypes.DEFAULT })
				.expect(200);

			expect(body.success).to.be.true;
			expect(body.businessHour).to.be.an('object');
			expect(body.businessHour.timezone).to.be.an('object').that.has.property('name').that.is.equal('Asia/Kolkata');
			expect(body.businessHour.workHours).to.be.an('array').with.lengthOf(7);

			const { workHours } = body.businessHour;

			expect(workHours[0].day).to.be.equal('Sunday');
			expect(workHours[0].start.utc.dayOfWeek).to.be.equal('Saturday');
			expect(workHours[0].finish.utc.dayOfWeek).to.be.equal('Sunday');
		});

		it('should allow agents to be available', async () => {
			const { body } = await makeAgentAvailable(credentials);
			expect(body).to.have.property('success', true);
		});
	});

	describe('[CE][BH] On Agent created/removed', () => {
		let defaultBH: ILivechatBusinessHour;
		let agent: ILivechatAgent;
		let agentCredentials: Credentials;

		before(async () => {
			await updateSetting('Livechat_enable_business_hours', true);
			await updateEESetting('Livechat_business_hour_type', LivechatBusinessHourBehaviors.SINGLE);
			// wait for callbacks to run
			await sleep(2000);

			defaultBH = await getDefaultBusinessHour();
			await openOrCloseBusinessHour(defaultBH, true);

			agent = await createUser();
			agentCredentials = await login(agent.username, password);
		});

		after(async () => {
			await deleteUser(agent);
		});

		it('should create a new agent and verify if it is assigned to the default business hour which is open', async () => {
			agent = await createAgent(agent.username);

			// the BH assignment runs on a fire-and-forget callback, so the create-agent request returns before it lands
			await retry(
				'agent BH assignment is async, so openBusinessHours may still be unset on the first fetch',
				async () => {
					const latestAgent: ILivechatAgent = await getMe(agentCredentials);
					expect(latestAgent).to.be.an('object');
					expect(latestAgent.openBusinessHours).to.be.an('array').of.length(1);
					expect(latestAgent?.openBusinessHours?.[0]).to.be.equal(defaultBH._id);
				},
				{ retries: 20, delayMs: 250 },
			);
		});

		it('should create a new agent and verify if it is assigned to the default business hour which is closed', async () => {
			await openOrCloseBusinessHour(defaultBH, false);

			// the BH close recalculates agent statuses asynchronously; wait for it to propagate (existing agent loses the
			// BH assignment) before creating the new agent, otherwise it is created while the BH still counts as open
			await retry(
				'BH close propagation is async, so the existing agent may still be assigned on the first fetch',
				async () => {
					const current: ILivechatAgent = await getMe(agentCredentials);
					expect(current.openBusinessHours ?? []).to.have.lengthOf(0);
				},
				{ retries: 20, delayMs: 250 },
			);

			const newUser: ILivechatAgent = await createUser();
			const newUserCredentials = await login(newUser.username, password);
			await createAgent(newUser.username);

			// createAgent sets the agent as available first and the async callback moves it to not-available, so the
			// first fetch can still show the intermediate available state
			await retry(
				'agent BH assignment is async, so statusLivechat may still be available on the first fetch',
				async () => {
					const latestAgent: ILivechatAgent = await getMe(newUserCredentials);
					expect(latestAgent).to.be.an('object');
					expect(latestAgent.openBusinessHours).to.be.undefined;
					expect(latestAgent.statusLivechat).to.be.equal(ILivechatAgentStatus.NOT_AVAILABLE);
				},
				{ retries: 20, delayMs: 250 },
			);

			// cleanup
			await deleteUser(newUser);
		});

		it('should verify if agent is assigned to BH when it is opened', async () => {
			// first verify if agent is not assigned to any BH
			let latestAgent: ILivechatAgent = await getMe(agentCredentials);
			expect(latestAgent).to.be.an('object');
			expect(latestAgent.openBusinessHours).to.be.an('array').of.length(0);
			expect(latestAgent.statusLivechat).to.be.equal(ILivechatAgentStatus.NOT_AVAILABLE);

			// now open BH
			await openOrCloseBusinessHour(defaultBH, true);

			// verify if agent is assigned to BH
			latestAgent = await getMe(agentCredentials);
			expect(latestAgent).to.be.an('object');
			expect(latestAgent.openBusinessHours).to.be.an('array').of.length(1);
			expect(latestAgent?.openBusinessHours?.[0]).to.be.equal(defaultBH._id);

			// verify if agent is able to make themselves available
			await makeAgentAvailable(agentCredentials as any);
		});

		it('should verify if BH related props are cleared when an agent is deleted', async () => {
			await removeAgent(agent._id);

			const latestAgent: ILivechatAgent = await getMe(agentCredentials);
			expect(latestAgent).to.be.an('object');
			expect(latestAgent.openBusinessHours).to.be.undefined;
			expect(latestAgent.statusLivechat).to.be.undefined;
		});

		describe('Special Case - Agent created, BH already enabled', () => {
			let newAgent: ILivechatAgent;
			let newAgentCredentials: Credentials;
			before(async () => {
				newAgent = await createUser({ roles: ['user', 'livechat-agent'] });
				newAgentCredentials = await login(newAgent.username, password);
			});
			after(async () => {
				await deleteUser(newAgent);
			});
			it('should verify a newly created agent to be assigned to the default business hour', async () => {
				const latestAgent: ILivechatAgent = await getMe(newAgentCredentials);
				expect(latestAgent).to.be.an('object');
				expect(latestAgent.openBusinessHours).to.be.an('array').of.length(1);
				expect(latestAgent?.openBusinessHours?.[0]).to.be.equal(defaultBH._id);
			});
		});
	});

	describe('[CE][BH] On Agent deactivated/activated', () => {
		let defaultBH: ILivechatBusinessHour;
		let agent: TestUser<ILivechatAgent>;

		before(async () => {
			await updateSetting('Livechat_enable_business_hours', true);
			await updateEESetting('Livechat_business_hour_type', LivechatBusinessHourBehaviors.SINGLE);
			// wait for callbacks to run
			await sleep(2000);

			defaultBH = await getDefaultBusinessHour();
			await openOrCloseBusinessHour(defaultBH, true);

			agent = await createUser();
			await createAgent(agent.username);
		});

		after(async () => {
			await deleteUser(agent);
			await updateSetting('Livechat_enable_business_hours', false);
		});

		it('should verify if agent becomes unavailable to take chats when user is deactivated', async () => {
			await makeAgentAvailable(await login(agent.username, password));
			await setUserActiveStatus(agent._id, false);

			const latestAgent = await getUserByUsername<ILivechatAgent>(agent.username);

			expect(latestAgent).to.be.an('object');
			expect(latestAgent.statusLivechat).to.be.equal(ILivechatAgentStatus.NOT_AVAILABLE);
		});

		it('should make a reactivated agent available on login during business hours', async (t) => {
			await openOrCloseBusinessHour(defaultBH, true);
			await setUserActiveStatus(agent._id, false);
			await setUserActiveStatus(agent._id, true);

			const agentCredentials = await login(agent.username, password);
			await retry(
				'wait for the reactivated agent to be assigned to the open business hour',
				async () => {
					const latestAgent: ILivechatAgent = await getMe(agentCredentials);
					expect(latestAgent.openBusinessHours).to.include(defaultBH._id);
				},
				{ retries: 20, delayMs: 250 },
			);

			await connectPresence(t, agentCredentials);
			const latestAgent = await getUserByUsername<ILivechatAgent>(agent.username);
			expect(latestAgent.statusLivechat).to.be.equal(ILivechatAgentStatus.AVAILABLE);
		});

		it('should keep a reactivated agent unavailable on login outside business hours', async (t) => {
			await openOrCloseBusinessHour(defaultBH, false);
			await setUserActiveStatus(agent._id, false);
			await setUserActiveStatus(agent._id, true);

			await connectPresence(t, await login(agent.username, password));
			const latestAgent = await getUserByUsername<ILivechatAgent>(agent.username);
			expect(latestAgent.statusLivechat).to.be.equal(ILivechatAgentStatus.NOT_AVAILABLE);
		});

		it('should verify if managers are not able to make deactivated agents available', async () => {
			await createManager();

			await setUserActiveStatus(agent._id, false);

			const response = await request
				.post(api('livechat/agent.status'))
				.set(credentials)
				.send({
					status: 'available',
					agentId: agent._id,
				})
				.expect(400);

			expect(response.body).to.have.property('success', false);
			expect(response.body).to.have.property('error', 'error-user-deactivated');
		});
	});
});
