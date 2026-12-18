import type { ILivechatContactChannel, Serialized } from '@rocket.chat/core-typings';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemMeta, ItemRow, ItemTitle } from '@rocket.chat/fuselage';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { OmnichannelRoomIcon } from '../../../../../components/RoomIcon/OmnichannelRoomIcon';
import { useTimeFromNow } from '../../../../../hooks/useTimeFromNow';
import { useVisitorInfo } from '../../../directory/hooks/useVisitorInfo';
import { useOmnichannelSource } from '../../../hooks/useOmnichannelSource';

export type ContactInfoChannelsItemProps = Serialized<ILivechatContactChannel>;

const ContactInfoChannelsItem = ({ visitor, details, blocked, lastChat }: ContactInfoChannelsItemProps) => {
	const { t } = useTranslation();
	const { getSourceLabel, getSourceName } = useOmnichannelSource();
	const getTimeFromNow = useTimeFromNow(true);

	const { data: visitorData } = useVisitorInfo(visitor.visitorId);

	const channelLabel = useMemo(() => {
		const phone: unknown = getSourceLabel(details);
		const externalId = details?.id ? visitorData?.externalIds?.find((e) => e.appId === details.id) : undefined;
		const username: unknown = externalId?.metadata?.username;

		if (typeof username === 'string' && typeof phone === 'string' && phone) {
			return `${username} - ${phone}`;
		}
		if (typeof username === 'string') return username;
		return typeof phone === 'string' ? phone : undefined;
	}, [visitorData?.externalIds, details, getSourceLabel]);

	return (
		<Item role='listitem' inset='lg'>
			{details && (
				<ItemMedia variant='icon'>
					<OmnichannelRoomIcon source={details} size='x18' placement='default' />
				</ItemMedia>
			)}
			<ItemContent>
				<ItemRow>
					<ItemTitle>
						{details && getSourceName(details)} {blocked && `(${t('Blocked')})`}
					</ItemTitle>
					{lastChat && <ItemMeta>{getTimeFromNow(lastChat.ts)}</ItemMeta>}
				</ItemRow>
				{channelLabel && <ItemDescription>{channelLabel}</ItemDescription>}
			</ItemContent>
		</Item>
	);
};

export default ContactInfoChannelsItem;
