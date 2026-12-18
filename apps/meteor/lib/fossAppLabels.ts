export const Utilities = {
	getI18nKeyForApp: (key: string, appId: string) => `app-${appId}.${key}` as const,
	curl: (_example: unknown) => '',
};
