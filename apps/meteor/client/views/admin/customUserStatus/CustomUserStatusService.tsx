import {
	Box,
	Callout,
	Skeleton,
	StatesAction,
	StatesIcon,
	StatesSubtitle,
	Text,
	ToggleSwitch,
} from '@rocket.chat/fuselage';
import { ContextualbarContent } from '@rocket.chat/ui-client';
import { useEndpoint, useSetting } from '@rocket.chat/ui-contexts';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { useActiveConnections } from '../../hooks/useActiveConnections';

const CustomUserStatusService = () => {
	const { t } = useTranslation();
	const result = useActiveConnections();
	const presenceDisabled = useSetting('Presence_broadcast_disabled', false);
	const togglePresenceServiceEndpoint = useEndpoint('POST', '/v1/presence.enableBroadcast');
	const disablePresenceService = useMutation({
		mutationFn: () => togglePresenceServiceEndpoint(),
	});

	if (result.isPending || disablePresenceService.isPending) {
		return (
			<Box paddingInline={16} paddingBlock={8}>
				<Skeleton />
				<Skeleton />
				<Skeleton />
				<Skeleton />
				<Skeleton />
			</Box>
		);
	}
	if (result.isError || disablePresenceService.isError) {
		return (
			<Box display='flex' flexDirection='column' alignItems='center' paddingBlock={20} color='default'>
				<StatesIcon name='circle-exclamation' />
				<StatesSubtitle>{t('Unable_to_load_active_connections')}</StatesSubtitle>
				<StatesAction icon='reload' onClick={() => result.refetch()}>
					{t('Retry')}
				</StatesAction>
			</Box>
		);
	}

	const { current } = result.data;

	return (
		<>
			<ContextualbarContent>
				<Box display='flex' flexDirection='column' gap={16} paddingBlock={16} flexGrow={1}>
					<Box display='flex' justifyContent='space-between'>
						<Text fontScale='p1'>{t('Service_status')}</Text>
						<ToggleSwitch
							disabled={disablePresenceService.isPending || !presenceDisabled}
							checked={!presenceDisabled}
							onChange={() => disablePresenceService.mutate()}
						/>
					</Box>
					<Box display='flex' fontScale='c1' justifyContent='space-between'>
						<Box>{t('Active_connections')}</Box>
						<Box>{current}</Box>
					</Box>
					{presenceDisabled && (
						<Callout type='danger' title={t('Service_disabled')}>
							{t('Service_disabled_description')}
						</Callout>
					)}
				</Box>
			</ContextualbarContent>
		</>
	);
};

export default CustomUserStatusService;
