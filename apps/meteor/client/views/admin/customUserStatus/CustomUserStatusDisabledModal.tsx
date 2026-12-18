import { GenericModal } from '@rocket.chat/ui-client';
import { useTranslation } from 'react-i18next';

export type CustomUserStatusDisabledModalProps = { canManageStatus: boolean; onConfirm: () => void; onClose: () => void };

const CustomUserStatusDisabledModal = ({ canManageStatus, onConfirm, onClose }: CustomUserStatusDisabledModalProps) => {
	const { t } = useTranslation();
	return canManageStatus ? (
		<GenericModal
			title={t('User_status_disabled_learn_more')}
			cancelText={t('Close')}
			confirmText={t('Go_to_workspace_settings')}
			onConfirm={onConfirm}
			onClose={onClose}
			onCancel={onClose}
			icon={null}
			variant='warning'
		>
			{t('Presence_broadcast_disabled_message')}
		</GenericModal>
	) : (
		<GenericModal title={t('User_status_disabled_learn_more')} confirmText={t('Close')} onConfirm={onClose} onClose={onClose} icon={null}>
			{t('Presence_broadcast_disabled_message')}
		</GenericModal>
	);
};

export default CustomUserStatusDisabledModal;
