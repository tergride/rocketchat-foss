import { NavBarItem } from '@rocket.chat/fuselage';
import { GenericMenu } from '@rocket.chat/ui-client';
import { useCurrentRoutePath } from '@rocket.chat/ui-contexts';
import type { HTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';

import { useAdministrationMenu } from './hooks/useAdministrationMenu';

export type NavBarItemAdministrationMenuProps = Omit<HTMLAttributes<HTMLElement>, 'is'>;

const NavBarItemAdministrationMenu = (props: NavBarItemAdministrationMenuProps) => {
	const { t } = useTranslation();
	const currentRoute = useCurrentRoutePath();

	const adminSection = useAdministrationMenu();

	const adminRoutesRegex = new RegExp(['/omnichannel/', '/admin'].join('|'));
	const pressed = adminRoutesRegex.test(currentRoute || '');

	if (adminSection.items.length === 0) {
		return null;
	}

	return (
		<GenericMenu
			sections={[adminSection]}
			title={t('Manage')}
			is={NavBarItem}
			icon='cog'
			pressed={pressed}
			placement='bottom-end'
			{...props}
		/>
	);
};

export default NavBarItemAdministrationMenu;
