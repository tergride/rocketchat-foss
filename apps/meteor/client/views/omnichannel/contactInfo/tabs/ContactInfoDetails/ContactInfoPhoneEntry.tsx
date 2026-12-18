import { IconButton } from '@rocket.chat/fuselage';
import { useClipboardWithToast } from '@rocket.chat/ui-client';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';

import ContactInfoDetailsEntry from './ContactInfoDetailsEntry';
import { parseOutboundPhoneNumber } from '../../../../../lib/voip/parseOutboundPhoneNumber';

export type ContactInfoPhoneEntryProps = Omit<ComponentProps<typeof ContactInfoDetailsEntry>, 'icon' | 'actions'>;

const ContactInfoPhoneEntry = ({ value, ...props }: ContactInfoPhoneEntryProps) => {
	const { t } = useTranslation();
	const { copy } = useClipboardWithToast(value);

	return (
		<ContactInfoDetailsEntry
			{...props}
			icon='phone'
			value={parseOutboundPhoneNumber(value)}
			actions={[<IconButton key={`${value}-copy`} onClick={() => copy()} size='tiny' icon='copy' title={t('Copy')} />]}
		/>
	);
};

export default ContactInfoPhoneEntry;
