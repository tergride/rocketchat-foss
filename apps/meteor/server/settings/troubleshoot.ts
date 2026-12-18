import { settingsRegistry } from '.';

export const createTroubleshootSettings = () =>
	settingsRegistry.addGroup('Troubleshoot', async function () {
		await this.add('Troubleshoot_Disable_Notifications', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Notifications_Alert',
		});

		await this.add('Presence_broadcast_disabled', false, {
			type: 'boolean',
			public: true,
			readonly: true,
			blocked: true,
			i18nDescription: 'Presence_broadcast_status_description',
		});

		await this.add('Troubleshoot_Disable_Presence_Broadcast', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Presence_Broadcast_Alert',
			blocked: process.env.OVERWRITE_SETTING_Troubleshoot_Disable_Presence_Broadcast?.toLowerCase() === 'true',
		});

		await this.add('Troubleshoot_Disable_Instance_Broadcast', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Instance_Broadcast_Alert',
		});
		await this.add('Troubleshoot_Disable_Sessions_Monitor', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Sessions_Monitor_Alert',
		});
		await this.add('Troubleshoot_Disable_Livechat_Activity_Monitor', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Livechat_Activity_Monitor_Alert',
		});

		await this.add('Troubleshoot_Disable_Data_Exporter_Processor', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Data_Exporter_Processor_Alert',
		});
		await this.add('Troubleshoot_Disable_Teams_Mention', false, {
			type: 'boolean',
			i18nDescription: 'Troubleshoot_Disable_Teams_Mention_Alert',
		});

		await this.add('Troubleshoot_Force_Caching_Version', '', {
			type: 'string',
			i18nDescription: 'Troubleshoot_Force_Caching_Version_Alert',
		});
	});
