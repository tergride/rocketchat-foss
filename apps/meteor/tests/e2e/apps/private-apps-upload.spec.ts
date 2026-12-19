import { Users } from '../fixtures/userStates';
import { HomeChannel } from '../page-objects';
import { test, expect } from '../utils/test';

test.use({ storageState: Users.admin.state });

test('FOSS does not offer a private app installer to administrators', async ({ page }) => {
	const home = new HomeChannel(page);
	await home.goto();
	await expect(home.navbar.btnHome).toBeVisible();
	await expect(home.navbar.btnMarketplace).toHaveCount(0);

	await page.goto('/marketplace/private');
	await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Upload private app' })).toHaveCount(0);
});
