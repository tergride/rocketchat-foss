import { useQuery } from '@tanstack/react-query';

export const useExternalComponentsQuery = () => {

	return useQuery({
		queryKey: ['apps/external-components'],

		queryFn: async () => [],

		staleTime: 10_000,
	});
};
