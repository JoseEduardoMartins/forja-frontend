/** Espera crescente após falha de rede (decisão 30): 2 s, 4 s, 8 s… até 5 min. */
export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** Espera antes da próxima tentativa, depois de `failures` falhas seguidas (1 ou mais). */
export function backoffDelay(failures: number): number {
  if (failures < 1) return 0;
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.min(failures - 1, 30), BACKOFF_MAX_MS);
}
