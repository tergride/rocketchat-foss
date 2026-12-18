import type { IRole } from '@rocket.chat/core-typings';

import type { BaseTest } from './test';

export async function createCustomRole(api: BaseTest['api'], data: Pick<IRole, 'name' | 'mandatory2fa'>) {
	return api.post('/roles.create', data);
}

export async function deleteCustomRole(api: BaseTest['api'], roleId: string) {
	return api.post('/roles.delete', { roleId });
}
