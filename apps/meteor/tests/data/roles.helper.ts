import type { Credentials } from '@rocket.chat/api-client';

import { api, credentials, request } from './api-data';

export const assignRoleToUser = async ({
	username,
	roleId,
	credentials: customCredentials,
}: {
	username: string;
	roleId: string;
	credentials?: Credentials;
}) => {
	const response = await request
		.post(api('roles.addUserToRole'))
		.set(customCredentials || credentials)
		.send({ username, roleId });
	return response.body.success as boolean;
};
