import { UiKitCoreApp } from '@rocket.chat/core-services';
import {
	ajv,
	validateBadRequestErrorResponse,
	validateForbiddenErrorResponse,
	validateUnauthorizedErrorResponse,
} from '@rocket.chat/rest-typings';
import type { MessageBlockActionUserInteraction } from '@rocket.chat/ui-kit';

import { API } from '../api';

const id = { type: 'string', minLength: 1 };

// Keep the existing web client contract without mounting the Apps Engine router.
API.default.post(
	'apps/ui.interaction/mention-core',
	{
		authRequired: true,
		body: ajv.compile<MessageBlockActionUserInteraction>({
			type: 'object',
			properties: {
				type: { const: 'blockAction' },
				actionId: { enum: ['dismiss', 'add-users', 'share-message'] },
				rid: id,
				mid: id,
				tmid: id,
				triggerId: id,
				container: {
					type: 'object',
					properties: { type: { const: 'message' }, id },
					required: ['type', 'id'],
					additionalProperties: false,
				},
				payload: {
					type: 'object',
					properties: { blockId: id, value: id },
					required: ['blockId', 'value'],
					additionalProperties: false,
				},
			},
			required: ['type', 'actionId', 'rid', 'mid', 'triggerId', 'container', 'payload'],
			additionalProperties: false,
		}),
		response: {
			200: ajv.compile<void>({
				type: 'object',
				properties: { success: { const: true } },
				required: ['success'],
				additionalProperties: false,
			}),
			400: validateBadRequestErrorResponse,
			401: validateUnauthorizedErrorResponse,
			403: validateForbiddenErrorResponse,
		},
	},
	async function action() {
		const { mid, rid, container, type, triggerId, actionId, payload } = this.bodyParams;
		if (container.id !== mid) {
			return API.default.failure('error-invalid-params');
		}

		await UiKitCoreApp.blockAction({
			appId: 'mention-core',
			user: this.user,
			visitor: undefined,
			room: rid,
			message: mid,
			container,
			type,
			triggerId,
			actionId,
			payload,
		});
		return API.default.success();
	},
);
