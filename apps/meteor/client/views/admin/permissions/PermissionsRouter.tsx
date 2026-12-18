import { useRouteParameter, usePermission } from '@rocket.chat/ui-contexts';

import PermissionsPage from './PermissionsPage';
import UsersInRole from './UsersInRole';
import NotAuthorizedPage from '../../notAuthorized/NotAuthorizedPage';

const PermissionsRouter = () => {
	const canViewPermission = usePermission('access-permissions');
	const canViewSettingPermission = usePermission('access-setting-permissions');
	const context = useRouteParameter('context');
	if (!canViewPermission && !canViewSettingPermission) {
		return <NotAuthorizedPage />;
	}

	if (context === 'users-in-role') {
		return <UsersInRole />;
	}

	return <PermissionsPage />;
};

export default PermissionsRouter;
