import { setTimeout as delay } from 'node:timers/promises';

import type { Page } from '@playwright/test';

import { DEFAULT_USER_CREDENTIALS } from './config/constants';
import { AccountSecurity, HomeChannel, Login } from './page-objects';
import { test, expect } from './utils/test';
import { createTestUser, type ITestUser } from './utils/user-helpers';

test.describe.serial('Forget session on window close setting', () => {
	let poLogin: Login;

	const login = async (page: Page, username: string) => {
		const form = new Login(page);
		const userMenu = new HomeChannel(page).navbar.btnUserMenu;
		const limit = /too many requests.*wait (\d+) seconds? before trying again/i;
		const rateLimit = page.getByText(limit);

		await form.login(username, DEFAULT_USER_CREDENTIALS.password);
		await expect(userMenu.or(rateLimit)).toBeVisible();
		if (await rateLimit.isVisible()) {
			// The preceding tab tests share this worker's login limit. Retry only an explicit, short cooldown.
			const seconds = Number((await rateLimit.innerText()).match(limit)?.[1]);
			expect(seconds).toBeLessThanOrEqual(10);
			await delay((seconds + 1) * 1000);
			await form.login(username, DEFAULT_USER_CREDENTIALS.password);
		}
		await expect(userMenu).toBeVisible();
	};

	test.beforeEach(async ({ page }) => {
		poLogin = new Login(page);

		await poLogin.goto();
	});

	test.describe('Setting off', async () => {
		test.beforeAll(async ({ api }) => {
			await expect(await api.post('/settings/Accounts_ForgetUserSessionOnWindowClose', { value: false })).toBeOK();
		});

		test('Login using credentials and reload to stay logged in', async ({ page, context }) => {
			await login(page, 'user1');

			const newPage = await context.newPage();
			await new HomeChannel(newPage).goto();

			await expect(new HomeChannel(newPage).navbar.btnUserMenu).toBeVisible();
		});
	});

	test.describe('Setting on', async () => {
		test.beforeAll(async ({ api }) => {
			await expect(await api.post('/settings/Accounts_ForgetUserSessionOnWindowClose', { value: true })).toBeOK();
		});

		test.afterAll(async ({ api }) => {
			await expect(await api.post('/settings/Accounts_ForgetUserSessionOnWindowClose', { value: false })).toBeOK();
		});

		test('Login using credentials and reload to stay logged in', async ({ page }) => {
			await login(page, 'user1');

			await page.reload();

			await expect(new HomeChannel(page).navbar.btnUserMenu).toBeVisible();
		});

		test('Login using credentials in a new tab after first tab logged in', async ({ page, context }) => {
			await login(page, 'user1');

			const newPage = await context.newPage();
			const newPoLogin = new Login(newPage);
			await newPoLogin.goto();

			await login(newPage, 'user1');
		});

		test.describe('E2EE save password flow', () => {
			// Dedicated throwaway user: resetE2EEPassword() calls Users.unsetLoginTokens(),
			// which would invalidate the shared admin login token the `api` fixture
			// authenticates with — breaking every subsequent admin-authenticated request
			// in the worker (e.g. the next spec's beforeAll settings changes silently 401).
			let e2eeUser: ITestUser;

			test.beforeAll(async ({ api }) => {
				await expect(await api.post('/settings/E2E_Enable', { value: true })).toBeOK();
				await expect(await api.post('/settings/E2E_Allow_Unencrypted_Messages', { value: false })).toBeOK();

				e2eeUser = await createTestUser(api);
			});

			test.afterAll(async ({ api }) => {
				await e2eeUser?.delete();
				await expect(await api.post('/settings/E2E_Allow_Unencrypted_Messages', { value: true })).toBeOK();
				await expect(await api.post('/settings/E2E_Enable', { value: false })).toBeOK();
			});

			test('E2EE save password button opens modal in SAVE_PASSWORD state', async ({ page }) => {
				const poHomeChannel = new HomeChannel(page);
				const poAccountSecurity = new AccountSecurity(page);

				await login(page, e2eeUser.data.username);

				await poAccountSecurity.goto();
				await poAccountSecurity.resetE2EEPassword();

				await poLogin.waitForDisplay();
				await login(page, e2eeUser.data.username);
				await expect(poHomeChannel.bannerSaveEncryptionPassword).toBeVisible();
				await poHomeChannel.bannerSaveEncryptionPassword.click();

				const randomPassword = await page.evaluate(() => window.sessionStorage.getItem('e2e.randomPassword') ?? '');
				expect(randomPassword).toBeTruthy();

				await expect(poHomeChannel.dialogSaveE2EEPassword).toBeVisible();
				await expect(poHomeChannel.dialogSaveE2EEPassword).toContainText(randomPassword);
			});
		});
	});
});
