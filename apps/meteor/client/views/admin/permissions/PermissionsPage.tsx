import { usePagination, Page, PageHeader, PageContent } from '@rocket.chat/ui-client';
import { usePermission } from '@rocket.chat/ui-contexts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import PermissionsTable from './PermissionsTable';
import { usePermissionsAndRoles } from './hooks/usePermissionsAndRoles';
import { PageTabs } from '../../../components/PageTabs';

export type PermissionsPageProps = { isEnterprise: boolean };

const PermissionsPage = () => {
	const { t } = useTranslation();
	const [filter, setFilter] = useState('');
	const canViewPermission = usePermission('access-permissions');
	const canViewSettingPermission = usePermission('access-setting-permissions');
	const defaultType = canViewPermission ? 'permissions' : 'settings';
	// TODO: evaluate switching to the other tab when the selected tab's permission is revoked mid-session
	const [type, setType] = useState(defaultType);

	const paginationData = usePagination();
	const { permissions, total, roleList } = usePermissionsAndRoles(type, filter, paginationData.itemsPerPage, paginationData.current);


	return (
		<Page flexDirection='row'>
			<Page>
				<PageHeader title={t('Permissions')} />
				<PageTabs
					items={[
						{ id: 'permissions', label: t('Permissions'), disabled: !canViewPermission },
						{ id: 'settings', label: t('Settings'), disabled: !canViewSettingPermission },
					]}
					selected={type}
					onSelect={setType}
				/>
				<PageContent marginBlockStart='x8' gap='x8'>
					<PermissionsTable
						roleList={roleList}
						permissions={permissions}
						total={total}
						setFilter={setFilter}
						paginationData={paginationData}
					/>
				</PageContent>
			</Page>
		</Page>
	);
};

export default PermissionsPage;
