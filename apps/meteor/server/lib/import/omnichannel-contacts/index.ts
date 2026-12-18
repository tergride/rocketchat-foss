import { Importers } from '..';
import { ContactImporter } from './ContactImporter';
import { License } from '../../../community';

License.onValidFeature('contact-id-verification', () => {
	Importers.add({
		key: 'omnichannel_contact',
		name: 'omnichannel_contacts_importer',
		importer: ContactImporter,
	});
});
