import { Button, ButtonGroup, Callout, IconButton } from '@rocket.chat/fuselage';
import { useSessionStorage } from '@rocket.chat/fuselage-hooks';
import { useEndpoint, useRouter } from '@rocket.chat/ui-contexts';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { useOmnichannelRoom } from '../../contexts/RoomContext';

const ComposerOmnichannelCallout = () => {
	const { t } = useTranslation();
	const room = useOmnichannelRoom();
	const { navigate } = useRouter();

	const { _id, contactId } = room;

	const calloutDescriptionId = useId();
	const [dismissed, setDismissed] = useSessionStorage(`contact-unknown-callout-${contactId}`, false);

	const getContactById = useEndpoint('GET', '/v1/omnichannel/contacts.get');
	const { data } = useQuery({ queryKey: ['getContactById', contactId], queryFn: () => getContactById({ contactId }) });

	if (dismissed || !data?.contact?.unknown) {
		return null;
	}

	return (
		<Callout
			role='status'
			aria-labelledby={calloutDescriptionId}
			actions={
				<ButtonGroup>
					<Button onClick={() => navigate(`/live/${_id}/contact-profile/edit`)} size='small'>
						{t('Add_contact')}
					</Button>
					<IconButton icon='cross' variant='secondary' size='small' title={t('Dismiss')} onClick={() => setDismissed(true)} />
				</ButtonGroup>
			}
		>
			<p id={calloutDescriptionId}>{t('Unknown_contact_callout_description')}</p>
		</Callout>
	);
};

export default ComposerOmnichannelCallout;
