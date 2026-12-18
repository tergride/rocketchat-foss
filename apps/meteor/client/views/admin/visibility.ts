import type { ISetting } from '@rocket.chat/core-typings';

// These groups can survive a restore even when their server module is missing.
const excludedGroups = new Set([
	'ABAC',
	'AI_Center',
	'Device_Management',
	'Enterprise',
	'Federation',
	'LDAP',
	'OTR',
	'Outlook_Calendar',
	'SAML',
	'Video_Conference',
	'WebRTC',
	'VoIP',
	'VoIP_TeamCollab',
]);

const excludedSettings = new Set([
	'Accounts_Default_User_Preferences_desktopNotificationVoiceCalls',
	'Accounts_Default_User_Preferences_voipRingerVolume',
	'Accounts_Default_User_Preferences_enableMobileRinging',
	'Accounts_Default_User_Preferences_notifyCalendarEvents',
	'Accounts_Default_User_Preferences_omnichannelTranscriptPDF',
	'Cloud_Workspace_AirGapped_Restrictions_Remaining_Days',
	'Omnichannel_call_provider',
]);

const excludedPrefixes =
	/^(?:ABAC_|AI_Center_|Apps_Framework_|Enterprise_|Federation_|LDAP_|Outlook_Calendar_|SAML_|VideoConf_|WebRTC_|XMPP_|VoIP_)/;

export function isAvailableGroup(group: string): boolean {
	return !excludedGroups.has(group);
}

export function isAvailableSetting(setting: Pick<ISetting, '_id' | 'group' | 'enterprise' | 'modules' | 'section'>): boolean {
	return (
		!setting.enterprise &&
		!setting.modules?.length &&
		isAvailableGroup(setting.group || setting._id) &&
		!excludedSettings.has(setting._id) &&
		!excludedPrefixes.test(setting._id) &&
		!setting.section?.startsWith('Custom OAuth:')
	);
}

const excludedPermissions = new Set([
	'access-marketplace',
	'manage-apps',
	'add-oauth-service',
	'access-federation',
	'view-federation-data',
	'call-management',
	'view-device-management',
	'view-engagement-dashboard',
	'request-pdf-transcript',
	'can-audit',
	'can-audit-log',
	'manage-cloud',
	'manage-license',
	'manage-licenses',
]);

// Presentation only. Server authorization and all inherited role assignments stay intact.
export function isAvailablePermission(id: string): boolean {
	if (id.startsWith('change-setting-')) {
		return isAvailableSetting({ _id: id.slice('change-setting-'.length) });
	}
	return !excludedPermissions.has(id) && !/(?:^abac-|^manage-abac-|^view-abac-|^videoconf-|^voip-|voice-calls$)/.test(id);
}
