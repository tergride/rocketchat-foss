import { mockAppRoot } from '@rocket.chat/mock-providers';
import { useSetting } from '@rocket.chat/ui-contexts';
import { act, render, screen } from '@testing-library/react';

import SettingsProvider from './SettingsProvider';
import { PublicSettingsCachedStore } from '../cachedStores';

jest.mock('../lib/cachedStores/CachedStore', () => ({ PrivateCachedStore: class {} }));
jest.mock('../cachedStores', () => {
	const { createDocumentMapStore } = jest.requireActual<typeof import('../lib/cachedStores/DocumentMapStore')>(
		'../lib/cachedStores/DocumentMapStore',
	);
	const publicStore = createDocumentMapStore<{ _id: string; value: boolean }>();
	const privateStore = createDocumentMapStore<{ _id: string; value: boolean }>();
	publicStore.getState().store({ _id: 'Presence_broadcast_disabled', value: true });
	privateStore.getState().store({ _id: 'Troubleshoot_Disable_Presence_Broadcast', value: true });

	return {
		PublicSettingsCachedStore: { store: publicStore, useReady: () => true },
		PrivateSettingsCachedStore: { store: privateStore, useReady: () => true },
	};
});

const PresenceSettings = () => {
	const disabled = useSetting('Presence_broadcast_disabled', false);
	const canReadSwitch = useSetting('Troubleshoot_Disable_Presence_Broadcast') !== undefined;
	return <div>{canReadSwitch && (disabled ? 'disabled' : 'enabled')}</div>;
};

it('keeps the public broadcast status live for managers with only the private switch in their settings', () => {
	render(
		<SettingsProvider>
			<PresenceSettings />
		</SettingsProvider>,
		{ wrapper: mockAppRoot().withPermission('manage-selected-settings').build() },
	);

	expect(screen.getByText('disabled')).toBeVisible();
	act(() => {
		PublicSettingsCachedStore.store.getState().update(
			({ _id }) => _id === 'Presence_broadcast_disabled',
			(record) => ({ ...record, value: false }),
		);
	});
	expect(screen.getByText('enabled')).toBeVisible();
});
