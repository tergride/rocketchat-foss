import { Box, Callout, Text, ToggleSwitch } from '@rocket.chat/fuselage';
import { ContextualbarContent } from '@rocket.chat/ui-client';
import { useEndpoint, usePermission, useSetting, useSettingStructure, useToastMessageDispatch } from '@rocket.chat/ui-contexts';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import CustomUserActiveConnections from './CustomUserActiveConnections';
import { getSettingPermissionId } from '../../../../lib/authorization';

const settingId = 'Troubleshoot_Disable_Presence_Broadcast';

const CustomUserStatusService = () => {
	const { t } = useTranslation();
	const presenceDisabled = useSetting('Presence_broadcast_disabled', false);
	const setting = useSettingStructure(settingId);
	const canEditAll = usePermission('edit-privileged-setting');
	const canManageSelected = usePermission('manage-selected-settings');
	const canEditBroadcast = usePermission(getSettingPermissionId(settingId));
	const canEdit = canEditAll || (canManageSelected && canEditBroadcast);
	const locked = !setting || setting.readonly || setting.blocked;
	const dispatchToastMessage = useToastMessageDispatch();
	const enableBroadcast = useEndpoint('POST', '/v1/presence.enableBroadcast');
	const mutation = useMutation({
		mutationFn: () => enableBroadcast(),
		onError: (error) => dispatchToastMessage({ type: 'error', message: error }),
	});

	return (
		<ContextualbarContent>
			<Box display='flex' flexDirection='column' gap={16} paddingBlock={16} flexGrow={1}>
				<Box display='flex' justifyContent='space-between'>
					<Text fontScale='p1'>{t('Service_status')}</Text>
					<ToggleSwitch
						aria-label={t('Service_status')}
						disabled={!presenceDisabled || !canEdit || locked || mutation.isPending}
						checked={!presenceDisabled}
						onChange={() => mutation.mutate()}
					/>
				</Box>
				<CustomUserActiveConnections />
				{presenceDisabled && (
					<Callout type='warning' title={t('Service_disabled')}>
						{!canEdit && t('Presence_broadcast_permission_required')}
						{canEdit && locked && t('Presence_broadcast_setting_locked')}
						{canEdit && !locked && t('Presence_broadcast_enable_description')}
					</Callout>
				)}
			</Box>
		</ContextualbarContent>
	);
};

export default CustomUserStatusService;
