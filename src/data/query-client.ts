import { QueryClient } from '@tanstack/react-query';

/**
 * Cliente do TanStack Query. As telas leem dos repositórios locais (SQLite);
 * o cache aqui evita leituras repetidas e centraliza a invalidação.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 2,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}
