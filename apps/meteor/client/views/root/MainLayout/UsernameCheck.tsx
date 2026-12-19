import { useSetting, useUser, useUserId } from '@rocket.chat/ui-contexts';
import type { ReactNode } from 'react';

import PasswordChangeCheck from './PasswordChangeCheck';
import RegisterUsername from './RegisterUsername';

export type UsernameCheckProps = {
	children: ReactNode;
	/**
	 * Shown while the user is being resolved. Required, because the right shape depends on whether the route
	 * renders inside the navigation chrome, and only the caller knows that.
	 */
	loadingElement: ReactNode;
};

const UsernameCheck = ({ children, loadingElement }: UsernameCheckProps) => {
	const userId = useUserId();
	const user = useUser();
	const allowAnonymousRead = useSetting('Accounts_AllowAnonymousRead', false);

	// Preload synchronizes /me. A second users.info request can be rate limited even for an existing account.
	if (userId && user?._id !== userId) {
		return loadingElement;
	}

	if (userId ? !user?.username : !allowAnonymousRead) {
		return <RegisterUsername />;
	}

	return <PasswordChangeCheck>{children}</PasswordChangeCheck>;
};

export default UsernameCheck;
