import { mockAppRoot } from '@rocket.chat/mock-providers';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import BannerSection from './BannerSection';

describe('BannerSection', () => {
	afterEach(() => {
		sessionStorage.removeItem('presence_cap_notifier');
	});

	it.each([0, 7])('ignores a saved air-gapped countdown of %i days for admins', (days) => {
		const { container } = render(<BannerSection />, {
			wrapper: mockAppRoot()
				.withJohnDoe()
				.withRole('admin')
				.withSetting('Cloud_Workspace_AirGapped_Restrictions_Remaining_Days', days)
				.build(),
		});

		expect(container).toBeEmptyDOMElement();
	});

	it('shows the disabled presence banner even with a saved air-gapped restriction', () => {
		render(<BannerSection />, {
			wrapper: mockAppRoot()
				.withJohnDoe()
				.withRole('admin')
				.withSetting('Cloud_Workspace_AirGapped_Restrictions_Remaining_Days', 0)
				.withSetting('Presence_broadcast_disabled', true)
				.build(),
		});

		expect(screen.getByText('User_status_temporarily_disabled')).toBeVisible();
		expect(screen.getByRole('button', { name: 'Learn_more' })).toBeVisible();
	});

	it('keeps the presence banner dismissed for the session', async () => {
		const wrapper = mockAppRoot().withSetting('Presence_broadcast_disabled', true).build();
		const { unmount } = render(<BannerSection />, { wrapper });

		await userEvent.click(screen.getByRole('button', { name: 'Close' }));
		expect(screen.queryByText('User_status_temporarily_disabled')).not.toBeInTheDocument();

		unmount();
		render(<BannerSection />, { wrapper });
		expect(screen.queryByText('User_status_temporarily_disabled')).not.toBeInTheDocument();
	});
});
