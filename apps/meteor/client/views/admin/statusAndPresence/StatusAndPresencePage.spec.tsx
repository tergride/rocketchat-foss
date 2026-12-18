import { mockAppRoot } from '@rocket.chat/mock-providers';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import StatusAndPresencePage from './StatusAndPresencePage';

jest.mock('../customUserStatus/CustomUserStatusTable', () => () => null);
jest.mock('./UserPresenceTab', () => () => null);

const settingId = 'Troubleshoot_Disable_Presence_Broadcast';

type PageOptions = {
	canManage?: boolean;
	panel?: boolean;
	permissions?: string[];
	blocked?: boolean;
};

const renderPage = ({ canManage = true, panel = false, permissions = [], blocked = false }: PageOptions = {}) => {
	const getConnections = jest.fn(() => ({ current: 3, max: 12, success: true as const }));
	const enableBroadcast = jest.fn(async () => null);
	const routeParams: Record<string, string> = panel ? { context: 'presence-service' } : {};
	const builder = mockAppRoot()
		.withJohnDoe()
		.withRouter({ getRouteParameters: () => routeParams })
		.withSetting('Presence_broadcast_disabled', panel)
		.withEndpoint('GET', '/v1/presence.getConnections', getConnections)
		.withEndpoint('POST', '/v1/presence.enableBroadcast', enableBroadcast);

	if (canManage) {
		builder.withPermission('manage-user-status');
	}

	if (permissions.length) {
		builder.withSetting(settingId, true, { blocked });
		permissions.forEach((permission) => builder.withPermission(permission));
	}

	render(
		<StatusAndPresencePage
			tab={canManage ? 'custom-status' : 'user-presence'}
			canManageCustomStatus={canManage}
			canManageUserPresence={!canManage}
			settingIds={[]}
		/>,
		{ wrapper: builder.build() },
	);

	return { getConnections, enableBroadcast };
};

describe('StatusAndPresencePage', () => {
	it('shows current and peak connections without a license or a usage limit', async () => {
		renderPage();
		expect(await screen.findByText('Active_connections')).toBeVisible();
		expect(screen.getByText('3')).toBeVisible();
		expect(screen.getByText('Peak_connections')).toBeVisible();
		expect(screen.getByText('12')).toBeVisible();
		expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
	});

	it('does not request connection counts without permission to manage custom statuses', () => {
		const { getConnections } = renderPage({ canManage: false, panel: true });
		expect(screen.queryByText('Presence_service')).not.toBeInTheDocument();
		expect(getConnections).not.toHaveBeenCalled();
	});

	it.each([{ permissions: [] }, { permissions: ['manage-selected-settings'] }, { permissions: [`change-setting-${settingId}`] }])(
		'explains why status managers cannot change the setting with $permissions',
		async ({ permissions }) => {
			const { enableBroadcast } = renderPage({ panel: true, permissions });
			expect(await screen.findByText('Presence_broadcast_permission_required')).toBeVisible();
			expect(screen.getByLabelText('Service_status')).toBeDisabled();
			expect(enableBroadcast).not.toHaveBeenCalled();
		},
	);

	it('shows why even an administrator cannot change a locked setting', async () => {
		renderPage({ panel: true, permissions: ['edit-privileged-setting'], blocked: true });
		expect(await screen.findByText('Presence_broadcast_setting_locked')).toBeVisible();
		expect(screen.getByLabelText('Service_status')).toBeDisabled();
	});

	it.each([{ permissions: ['edit-privileged-setting'] }, { permissions: ['manage-selected-settings', `change-setting-${settingId}`] }])(
		'allows enabling broadcast with $permissions',
		async ({ permissions }) => {
			const { enableBroadcast } = renderPage({ panel: true, permissions });
			expect(await screen.findByText('Presence_broadcast_enable_description')).toBeVisible();
			await userEvent.click(screen.getByLabelText('Service_status'));
			await waitFor(() => expect(enableBroadcast).toHaveBeenCalledTimes(1));
		},
	);
});
