import { faker } from '@faker-js/faker/locale/af_ZA';

import { createAuxContext } from '../fixtures/createAuxContext';
import { Users } from '../fixtures/userStates';
import { OmnichannelContactCenterChats } from '../page-objects/omnichannel';
import { setSettingValueById } from '../utils';
import { createAgent, makeAgentAvailable } from '../utils/omnichannel/agents';
import { createConversation } from '../utils/omnichannel/rooms';
import { test, expect } from '../utils/test';

test.use({ storageState: Users.user1.state });

test.describe('OC - Contact Center - Chats', () => {
	const conversations: Awaited<ReturnType<typeof createConversation>>[] = [];
	let session: Awaited<ReturnType<typeof createAuxContext>>;
	let agent: Awaited<ReturnType<typeof createAgent>>;

	let poOmniChats: OmnichannelContactCenterChats;

	const uuid = faker.string.uuid();
	const visitorA = `visitorA_${uuid}`;
	const visitorB = `visitorB_${uuid}`;

	test.beforeAll(async ({ api }) => {
		expect((await setSettingValueById(api, 'Livechat_Routing_Method', 'Auto_Selection')).status()).toBe(200);
	});

	test.beforeAll(async ({ api, browser }) => {
		agent = await createAgent(api, 'user1');
		session = await createAuxContext(browser, Users.user1);

		expect((await makeAgentAvailable(api, agent.data._id)).status()).toBe(200);
	});

	test.beforeAll(async ({ api }) => {
		for (const visitorName of [visitorA, visitorB]) {
			conversations.push(await createConversation(api, { agentId: agent.data._id, visitorName }));
		}
	});

	test.beforeEach(async ({ page }) => {
		poOmniChats = new OmnichannelContactCenterChats(page);

		await poOmniChats.goto();
	});

	test.afterEach(async ({ page }) => {
		await page.close();
	});

	test.afterAll(async ({ api }) => {
		await Promise.all(conversations.map((conversation) => conversation.delete()));
		await session?.page.close();
		await agent?.delete();
		expect((await setSettingValueById(api, 'Livechat_Routing_Method', 'Auto_Selection')).status()).toBe(200);
	});

	test(`OC - Contact Center - Chats - Filter from and to same date`, async ({ page }) => {
		await test.step('expect conversations to be visible', async () => {
			await poOmniChats.inputSearch.fill(uuid);
			await expect(poOmniChats.table.findRowByName(visitorA)).toBeVisible();
			await expect(poOmniChats.table.findRowByName(visitorB)).toBeVisible();
		});

		await test.step('expect to filter [from] and [to] today', async () => {
			const [chatA] = conversations.map((c) => c.data);
			const [todayString] = new Date(chatA.room.ts).toISOString().split('T');
			await poOmniChats.btnFilters.click();
			await expect(page).toHaveURL('/omnichannel/current/chats/filters');
			await poOmniChats.filters.inputFrom.fill(todayString);
			await poOmniChats.filters.inputTo.fill(todayString);
			const updated = page.waitForResponse('**/api/v1/livechat/rooms*');
			await poOmniChats.filters.btnApply.click();
			expect((await updated).ok()).toBe(true);
		});

		await test.step('expect conversations to be visible', async () => {
			await expect(poOmniChats.table.findRowByName(visitorA)).toBeVisible();
			await expect(poOmniChats.table.findRowByName(visitorB)).toBeVisible();
		});
	});
});
