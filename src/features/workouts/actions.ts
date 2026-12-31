import type { LocalData } from '@/features/sync/LocalDataProvider';

type Repositories = LocalData['repositories'];

/**
 * "Montar meu treino" (decisão 90): um plano manual com os dias da preferência, vazios, no ambiente
 * padrão (ou sem ambiente, quando não há nenhum). Sem preferências, três dias.
 */
export function createManualPlan(repositories: Repositories) {
  const days = repositories.preferences.get()?.daysPerWeek ?? 3;
  const environmentId = repositories.environments.getDefault()?.id ?? null;
  return repositories.plans.createManual({ days, environmentId });
}

/** O nome de cada ambiente da conta, para mostrar onde é cada dia. */
export function environmentNames(repositories: Repositories): Map<string, string> {
  return new Map(repositories.environments.list().map((e) => [e.id, e.name]));
}
