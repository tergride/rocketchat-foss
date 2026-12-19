import { Box, Skeleton, StatesAction, StatesIcon, StatesSubtitle } from '@rocket.chat/fuselage';
import { useTranslation } from 'react-i18next';

import { useActiveConnections } from '../../hooks/useActiveConnections';

const CustomUserActiveConnections = ({ compact = false }: { compact?: boolean }) => {
	const { t } = useTranslation();
	const result = useActiveConnections();

	if (result.isPending) {
		return <Skeleton width='x160' />;
	}

	if (result.isError) {
		if (compact) {
			return null;
		}

		return (
			<Box display='flex' flexDirection='column' alignItems='center' paddingBlock='x20'>
				<StatesIcon name='circle-exclamation' />
				<StatesSubtitle>{t('Unable_to_load_active_connections')}</StatesSubtitle>
				<StatesAction icon='reload' onClick={() => result.refetch()}>
					{t('Retry')}
				</StatesAction>
			</Box>
		);
	}

	const { current, max } = result.data;

	return (
		<Box display='flex' flexDirection='column' fontScale='c1' gap={compact ? 0 : 'x8'}>
			<Box display='flex' justifyContent='space-between' gap='x8'>
				<Box>{t('Active_connections')}</Box>
				<Box>{current}</Box>
			</Box>
			<Box display='flex' justifyContent='space-between' gap='x8'>
				<Box>{t('Peak_connections')}</Box>
				<Box>{max}</Box>
			</Box>
		</Box>
	);
};

export default CustomUserActiveConnections;
