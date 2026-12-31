import type { ActivePlan } from '@/data/repositories/plans';
import { swapExercise, type SwapResult } from '@/domain/generator/swap';
import type { Catalog } from '@/domain/types';
import { roleFor } from '@/domain/workout/items';
import type { LocalData } from '@/features/sync/LocalDataProvider';

/**
 * "Trocar exercício" no plano gravado (6.4, GER-28): sorteia, com uma semente nova, outro exercício
 * do mesmo padrão e músculo, possível no ambiente do dia. Nada muda até a pessoa aplicar.
 */
export function proposeSwap(
  repositories: LocalData['repositories'],
  active: ActivePlan,
  dayIndex: number,
  position: number,
  catalogs: { global: Catalog; all: Catalog },
): SwapResult {
  const input = repositories.generation.input();
  if (!input.ok) {
    return {
      ok: false,
      message:
        input.reason === 'no_environment'
          ? 'Cadastre um ambiente para trocar exercícios.'
          : 'Complete os seus dados no Perfil para trocar exercícios.',
    };
  }
  const dayEnvironments = active.workouts.map((w) =>
    repositories.generation.environment(w.environmentId),
  );
  if (dayEnvironments.some((d) => d === null)) {
    return { ok: false, message: 'Cadastre um ambiente para trocar exercícios.' };
  }
  const byId = new Map(catalogs.all.exercises.map((e) => [e.id, e]));
  const current = byId.get(active.workouts[dayIndex]?.exercises[position]?.exerciseId ?? '');
  if (!current) return { ok: false, message: 'Exercício não encontrado.' };
  // O próprio exercício entra no catálogo só para ser achado; os substitutos vêm do global.
  const catalog = catalogs.global.exercises.some((e) => e.id === current.id)
    ? catalogs.global
    : { ...catalogs.global, exercises: [...catalogs.global.exercises, current] };
  return swapExercise(
    {
      generationInput: { ...input.input, dayEnvironments: dayEnvironments.map((d) => d!) },
      days: active.workouts.map((w) => ({
        exercises: w.exercises.map((e) => ({
          exerciseId: e.exerciseId,
          role: roleFor(byId.get(e.exerciseId) ?? { movementPattern: 'core' }),
        })),
      })),
    },
    dayIndex,
    position,
    catalog,
    repositories.generation.newSeed(),
  );
}
