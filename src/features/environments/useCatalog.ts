import { useMemo } from 'react';

import { useLocalData } from '@/features/sync/LocalDataProvider';

/** O catálogo no formato do domínio e os modelos de ambiente, lidos uma vez por conta aberta. */
export function useEnvironmentCatalog() {
  const { repositories } = useLocalData();
  return useMemo(
    () => ({
      catalog: repositories.catalog.domainCatalog(),
      templates: repositories.catalog.environmentTemplates(),
    }),
    [repositories],
  );
}
