import { mockAppRoot } from '@rocket.chat/mock-providers';
import { renderHook } from '@testing-library/react';

import { useUpsellActions } from './useUpsellActions';

describe('useUpsellActions', () => {
	it('shows the upsell by default without a license', () => {
		const { result } = renderHook(() => useUpsellActions(), {
			wrapper: mockAppRoot().build(),
		});

		expect(result.current.shouldShowUpsell).toBe(true);
		expect(result.current.cloudWorkspaceHadTrial).toBe(false);
	});

	it('does not grant access based on the module flag alone', () => {
		const { result } = renderHook(() => useUpsellActions(true), {
			wrapper: mockAppRoot().withJohnDoe().withSetting('Cloud_Workspace_Had_Trial', true).build(),
		});

		expect(result.current.shouldShowUpsell).toBe(true);
		expect(result.current.cloudWorkspaceHadTrial).toBe(true);
	});
});
