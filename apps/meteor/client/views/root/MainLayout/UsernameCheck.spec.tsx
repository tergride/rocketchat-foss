import { mockAppRoot } from '@rocket.chat/mock-providers';
import { render, screen } from '@testing-library/react';

import UsernameCheck from './UsernameCheck';

jest.mock('./PasswordChangeCheck', () => ({ __esModule: true, default: () => <div>password-check</div> }));
jest.mock('./RegisterUsername', () => ({ __esModule: true, default: () => <div>choose-username</div> }));

const renderCheck = (root: ReturnType<typeof mockAppRoot>) =>
	render(<UsernameCheck loadingElement={<div>loading</div>}>chat</UsernameCheck>, { wrapper: root.build() });

it('uses the synchronized profile without requesting users.info again', () => {
	const getUserInfo = jest.fn();
	renderCheck(mockAppRoot().withJohnDoe().withEndpoint('GET', '/v1/users.info', getUserInfo));

	expect(screen.getByText('password-check')).toBeInTheDocument();
	expect(getUserInfo).not.toHaveBeenCalled();
});

it('asks for a username when the synchronized account has none', () => {
	renderCheck(mockAppRoot().withJohnDoe({ username: undefined }));

	expect(screen.getByText('choose-username')).toBeInTheDocument();
});

it('waits for the right profile when switching accounts', () => {
	renderCheck(mockAppRoot().withJohnDoe({ _id: 'previous-user' }));

	expect(screen.getByText('loading')).toBeInTheDocument();
});

it('keeps anonymous reading available without a profile', () => {
	renderCheck(mockAppRoot().withAnonymous().withSetting('Accounts_AllowAnonymousRead', true));

	expect(screen.getByText('password-check')).toBeInTheDocument();
});
