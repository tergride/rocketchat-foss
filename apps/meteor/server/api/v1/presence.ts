import { isClientSafeError, Presence } from '@rocket.chat/core-services';
import { Settings } from '@rocket.chat/models';
import { ajv, validateUnauthorizedErrorResponse, validateForbiddenErrorResponse } from '@rocket.chat/rest-typings';

import { API } from '../api';
import { saveSettingsBulk } from '../../settings/lib/saveSettingsBulk';

API.v1.get(
	'presence.getConnections',
	{
		authRequired: true,
		permissionsRequired: ['manage-user-status'],
		response: {
			200: ajv.compile<{ current: number; max: number; success: true }>({
				type: 'object',
				properties: {
					current: { type: 'number' },
					max: { type: 'number' },
					success: {
						type: 'boolean',
						enum: [true],
					},
				},
				required: ['current', 'max', 'success'],
				additionalProperties: false,
			}),
			401: validateUnauthorizedErrorResponse,
			403: validateForbiddenErrorResponse,
		},
	},
	async function action() {
		const result = await Presence.getConnectionCount();

		return API.v1.success(result);
	},
);

API.v1.post(
	'presence.enableBroadcast',
	{
		authRequired: true,
		permissionsRequired: ['manage-user-status'],
		twoFactorRequired: true,
		twoFactorOptions: { disableRememberMe: true },
		response: {
			200: ajv.compile<{ success: true }>({
				type: 'object',
				properties: {
					success: {
						type: 'boolean',
						enum: [true],
					},
				},
				required: ['success'],
				additionalProperties: false,
			}),
			401: validateUnauthorizedErrorResponse,
			403: validateForbiddenErrorResponse,
		},
	},
	async function action() {
		const _id = 'Troubleshoot_Disable_Presence_Broadcast';
		const setting = await Settings.findOneNotHiddenById(_id);
		if (!setting || setting.blocked || setting.readonly) {
			return API.v1.forbidden();
		}

		try {
			await saveSettingsBulk(this.userId, [{ _id, value: false }], {
				username: this.user.username ?? '',
				ip: this.requestIp ?? '',
				useragent: this.request.headers.get('user-agent') ?? '',
			});
		} catch (error) {
			if (isClientSafeError(error) && error.error === 'error-action-not-allowed') {
				return API.v1.forbidden();
			}
			throw error;
		}

		return API.v1.success({});
	},
);
