/**
 * O próximo treino (decisão 109): o dia seguinte, no plano, ao último concluído; depois do último,
 * o primeiro. Sem sessão concluída ou com ela fora do plano atual, o primeiro dia.
 */
export function nextWorkoutId(
  workouts: readonly { id: string; position: number }[],
  lastCompletedWorkoutId: string | null,
): string | null {
  const ordered = [...workouts].sort((a, b) => a.position - b.position);
  if (ordered.length === 0) return null;
  const last = ordered.findIndex((w) => w.id === lastCompletedWorkoutId);
  return ordered[(last + 1) % ordered.length]!.id;
}
