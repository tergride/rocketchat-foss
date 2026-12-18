import type { ILivechatContact } from '@rocket.chat/core-typings';
import { Box, States, StatesIcon, StatesTitle, Throbber } from '@rocket.chat/fuselage';
import { VirtualizedScrollbars, ContextualbarContent, ContextualbarEmptyContent } from '@rocket.chat/ui-client';
import { useEndpoint } from '@rocket.chat/ui-contexts';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Virtuoso } from 'react-virtuoso';

import ContactInfoChannelsItem from './ContactInfoChannelsItem';
import ListViewport from '../../../../../components/ListViewport';

export type ContactInfoChannelsProps = {
	contact: Pick<ILivechatContact, '_id'>;
};

const ContactInfoChannels = ({ contact }: ContactInfoChannelsProps) => {
	const { t } = useTranslation();

	const getContactChannels = useEndpoint('GET', '/v1/omnichannel/contacts.channels');
	const { data, isError, isPending } = useQuery({
		queryKey: ['getContactChannels', contact._id],
		queryFn: () => getContactChannels({ contactId: contact._id }),
	});

	if (isPending) {
		return (
			<ContextualbarContent>
				<Box paddingBlock={12}>
					<Throbber size='x12' />
				</Box>
			</ContextualbarContent>
		);
	}

	if (isError) {
		return (
			<ContextualbarContent flush>
				<States>
					<StatesIcon name='warning' variation='danger' />
					<StatesTitle>{t('Something_went_wrong')}</StatesTitle>
				</States>
			</ContextualbarContent>
		);
	}

	return (
		<ContextualbarContent flush>
			{data.channels?.length === 0 && (
				<ContextualbarEmptyContent icon='balloon' title={t('No_channels_yet')} subtitle={t('No_channels_yet_description')} />
			)}
			{data.channels && data.channels.length > 0 && (
				<>
					<Box is='span' fontScale='p2' paddingBlockStart={24} paddingInlineStart={24} marginBlockEnd={8}>
						{t('Last_contacts')}
					</Box>
					<ListViewport role='list'>
						<VirtualizedScrollbars>
							<Virtuoso
								totalCount={data.channels.length}
								overscan={25}
								data={data?.channels}
								itemContent={(index, data) => <ContactInfoChannelsItem key={index} {...data} />}
							/>
						</VirtualizedScrollbars>
					</ListViewport>
				</>
			)}
		</ContextualbarContent>
	);
};

export default ContactInfoChannels;
