import type { GenericMenuItemProps } from '@rocket.chat/ui-client';
import { useAtLeastOnePermission, usePermission, useRouter, useSetting } from '@rocket.chat/ui-contexts';
import { useTranslation } from 'react-i18next';

const ADMIN_PERMISSIONS = [
	'view-statistics',
	'run-import',
	'view-user-administration',
	'view-room-administration',
	'create-invite-links',
	'view-logs',
	'manage-sounds',
	'manage-email-inbox',
	'manage-emoji',
	'manage-outgoing-integrations',
	'manage-own-outgoing-integrations',
	'manage-incoming-integrations',
	'manage-own-incoming-integrations',
	'manage-oauth-apps',
	'access-mailer',
	'manage-user-status',
	'access-permissions',
	'access-setting-permissions',
	'view-privileged-setting',
	'edit-privileged-setting',
	'manage-selected-settings',
	'view-moderation-console',
];

export const useAdministrationMenu = () => {
	const router = useRouter();
	const { t } = useTranslation();

	const isAdmin = useAtLeastOnePermission(ADMIN_PERMISSIONS);
	const isOmnichannel = usePermission('view-livechat-manager');
	const livechatEnabled = useSetting('Livechat_enabled', false);

	const workspace: GenericMenuItemProps = {
		id: 'workspace',
		content: t('Workspace'),
		onClick: () => router.navigate('/admin'),
	};
	const omnichannel: GenericMenuItemProps = {
		id: 'omnichannel',
		content: t('Omnichannel'),
		onClick: () => router.navigate('/omnichannel'),
	};

	return {
		title: t('Manage'),
		items: [isAdmin && workspace, livechatEnabled && isOmnichannel && omnichannel].filter(Boolean) as GenericMenuItemProps[],
	};
};
