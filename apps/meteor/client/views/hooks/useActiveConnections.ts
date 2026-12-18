import { useEndpoint } from '@rocket.chat/ui-contexts';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';

export const useActiveConnections = (): UseQueryResult<{ max: number; current: number; percentage: number }> => {
	const getConnections = useEndpoint('GET', '/v1/presence.getConnections');
	return useQuery({
		queryKey: ['userConnections'],

		queryFn: async () => {
			const { current, max } = await getConnections();
			return { current, max, percentage: max > 0 ? Math.min((current / max) * 100, 100) : 0 };
		},

		staleTime: 1000 * 60,
		refetchInterval: 1000 * 60,
	});
};
