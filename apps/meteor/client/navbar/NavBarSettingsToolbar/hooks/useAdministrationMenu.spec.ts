import { mockAppRoot } from '@rocket.chat/mock-providers';
import { renderHook, waitFor } from '@testing-library/react';

import { useAdministrationMenu } from './useAdministrationMenu';

it('should return the omnichannel item when Livechat is enabled and the user has permission', async () => {
	const { result } = renderHook(() => useAdministrationMenu(), {
		wrapper: mockAppRoot().withSetting('Livechat_enabled', true).withPermission('view-livechat-manager').build(),
	});

	await waitFor(() =>
		expect(result.current.items[0]).toEqual(
			expect.objectContaining({
				id: 'omnichannel',
			}),
		),
	);
});

it('should hide the omnichannel item when Livechat is disabled even if the user has permission', () => {
	const { result } = renderHook(() => useAdministrationMenu(), {
		wrapper: mockAppRoot().withSetting('Livechat_enabled', false).withPermission('view-livechat-manager').build(),
	});

	expect(result.current.items).not.toContainEqual(expect.objectContaining({ id: 'omnichannel' }));
});

it('should show administration item if has at least one admin permission', async () => {
	const { result } = renderHook(() => useAdministrationMenu(), {
		wrapper: mockAppRoot()
			.withEndpoint('GET', '/v1/licenses.info', () => ({
				// @ts-expect-error this is a mock
				license: {},
			}))
			.withEndpoint('GET', '/v1/cloud.registrationStatus', () => ({
				registrationStatus: {
					workspaceRegistered: false,
				} as any,
			}))
			.withPermission('access-permissions')
			.build(),
	});

	await waitFor(() =>
		expect(result.current.items[0]).toEqual(
			expect.objectContaining({
				id: 'workspace',
			}),
		),
	);
});
