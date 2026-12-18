import { mockAppRoot } from '@rocket.chat/mock-providers';
import { QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';

import { useUserMenu } from './useUserMenu';

// Mock userStatuses to avoid sdk.stream to call Meteor.connection.subscribe
jest.mock('../../../../lib/userStatuses', () => ({
	userStatuses: {
		watch: jest.fn(() => () => undefined),
		sync: jest.fn(() => Promise.resolve()),
	},
}));

const fakeUser = {
	_id: 'john.doe',
	username: 'john.doe',
	name: 'John Doe',
	createdAt: new Date(),
	active: true,
	_updatedAt: new Date(),
	roles: ['admin'],
	type: 'user' as const,
};

it('keeps the built-in menu and does not request app actions even for an admin with manage-apps', async () => {
	const getActionButtons = jest.fn(() => []);
	const queryClient = new QueryClient();
	const { result } = renderHook(() => useUserMenu(fakeUser), {
		wrapper: mockAppRoot()
			.withJohnDoe()
			.withRole('admin')
			.withPermission('manage-apps')
			.withEndpoint('GET', '/apps/actionButtons', getActionButtons)
			.withQueryClient(queryClient)
			.build(),
	});

	await waitFor(() => expect(queryClient.isFetching()).toBe(0));
	expect(getActionButtons).not.toHaveBeenCalled();
	expect(result.current.map(({ title }) => title)).not.toContain('Apps');
	expect(result.current.flatMap(({ items }) => items.map(({ id }) => id))).toEqual(expect.arrayContaining(['keyboardShortcuts', 'logout']));
});
