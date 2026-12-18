import { Accordion, AccordionItem, Button, ModalContent, ModalFooter, ModalFooterControllers } from '@rocket.chat/fuselage';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type CreateRoomModalContentProps = {
	details: ReactNode;
	security: ReactNode;
	onCancel: () => void;
	submitDisabled?: boolean;
	isSubmitting: boolean;
};

const CreateRoomModalContent = ({ details, security, onCancel, submitDisabled, isSubmitting }: CreateRoomModalContentProps) => {
	const { t } = useTranslation();

	return (
		<>
			<ModalContent>
				{details}
				<Accordion>
					<AccordionItem title={t('Advanced_settings')}>{security}</AccordionItem>
				</Accordion>
			</ModalContent>
			<ModalFooter>
				<ModalFooterControllers>
					<Button onClick={onCancel}>{t('Cancel')}</Button>
					<Button type='submit' variant='primary' disabled={submitDisabled} loading={isSubmitting}>
						{t('Create')}
					</Button>
				</ModalFooterControllers>
			</ModalFooter>
		</>
	);
};

export default CreateRoomModalContent;
