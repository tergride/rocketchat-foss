export const getNestedProp = (customFields: Record<string, any>, property: string): unknown => {
	try {
		return property
			.split('.')
			.reduce<unknown>(
				(acc, el) => (acc && typeof acc === 'object' && Object.hasOwn(acc, el) ? (acc as Record<string, unknown>)[el] : undefined),
				customFields,
			);
	} catch {
		// ignore errors
	}
};
