// Aggregation projections differ between the data and count queries for the same report.
export const readAnalyticsRows = <T>(cursor: { toArray(): Promise<T[]> }): Promise<T[]> => cursor.toArray();
