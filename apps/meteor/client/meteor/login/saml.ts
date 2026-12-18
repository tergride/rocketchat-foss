import { Random } from '@rocket.chat/random';
import type { Meteor } from 'meteor/meteor';

import { handleLogin } from '../../lib/2fa/overrideLoginMethod';
import { callLoginMethod, registerLoginWithMethod } from '../accounts';

declare module 'meteor/accounts-base' {
	// oxlint-disable-next-line @typescript-eslint/no-namespace
	namespace Accounts {
		/**
		 * There is one case where the onlogout event is triggered with no user:
		 * during the deletion, the user is logged out, and the framework try to get the user from the database.
		 */
		function onLogout(func: (options: { user?: Meteor.User; connection: Meteor.Connection }) => void): void;
	}
}

declare module 'meteor/service-configuration' {
	interface Configuration {
		logoutBehaviour?: 'SAML' | 'Local';
		idpSLORedirectURL?: string;
	}
}

registerLoginWithMethod('loginWithSaml', (options: { provider: string; credentialToken?: string } = { provider: '' }) => {
	options.credentialToken = `id-${Random.id()}`;

	let url = `_saml/authorize/${options.provider}/${options.credentialToken}`;

	// Forward the loginClient so the session can be deep-linked back to the native client.
	const loginClient = new URLSearchParams(window.location.search).get('loginClient');
	if (loginClient === 'desktop' || loginClient === 'mobile') {
		url += `?loginClient=${loginClient}`;
	}

	window.location.href = url;
});

const loginWithSamlTokenOnly = (credentialToken: string) =>
	callLoginMethod({
		methodArguments: [
			{
				saml: true,
				credentialToken,
			},
		],
	});

const loginWithSamlTokenAndTOTP = (credentialToken: string, code: string) =>
	callLoginMethod({
		methodArguments: [
			{
				totp: {
					login: {
						saml: true,
						credentialToken,
					},
					code,
				},
			},
		],
	});

export const loginWithSamlToken = handleLogin(loginWithSamlTokenOnly, loginWithSamlTokenAndTOTP);
