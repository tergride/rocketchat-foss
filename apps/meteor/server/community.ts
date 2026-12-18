import { createHash } from 'node:crypto';

import type { ILicenseV3 } from '@rocket.chat/core-typings';
import type { MiddlewareHandler } from 'hono';

import type { TypedOptions } from './api/definition';

const workspace = () => process.env.ROOT_URL ?? '';
const unavailable = () => {
	throw new Error('Enterprise component unavailable in this FOSS build');
};
const noEvents = (..._args: unknown[]) => undefined;

export const License = {
	hasModule: (_name: string) => false,
	hasValidLicense: () => false,
	hasOfflineLicense: () => false,
	getLicense: (): ILicenseV3 | undefined => undefined,
	getModules: () => [],
	getTags: (): { name: string }[] => [],
	getWorkspaceUrl: workspace,
	getHashedWorkspaceUrl: () => createHash('sha256').update(workspace()).digest('hex'),
	onValidFeature: noEvents,
	onInvalidateLicense: noEvents,
	onValidateLicense: noEvents,
	onLimitReached: noEvents,
	// Community workspaces have no monthly active contacts limit.
	shouldPreventAction: async (limit: string, _amount?: number) => limit !== 'monthlyActiveContacts',
};
export const applyLicense = (..._args: unknown[]) => unavailable();
export class DuplicatedLicenseError extends Error {}

export function communityRoute(options: TypedOptions): MiddlewareHandler {
	return async (ctx, next) => {
		if (options.licenseRequired || options.license?.length) {
			return ctx.json({ success: false, error: 'Enterprise component unavailable', errorType: 'error-action-not-allowed' }, 403);
		}
		return next();
	};
}

export const AbacErrorCode = {
	NotEnabled: 'not-enabled',
	InvalidAttributes: 'invalid-attributes',
	InvalidAttributeValues: 'invalid-attribute-values',
	AttributesRoomConversion: 'room-conversion',
	AttributesOwnerMustBeCaller: 'owner-must-be-caller',
	AttributesPrivateRoomsOnly: 'private-rooms-only',
};
export class AbacContractError extends Error {
	constructor(reason: string, options?: ErrorOptions) {
		super(`ABAC unavailable: ${reason}`, options);
	}
}
export const validateFederatedUsername = (_name: string) => false;
