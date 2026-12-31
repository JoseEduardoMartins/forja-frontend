import { createRandom } from '../random/seeded';
import type { Catalog } from '../types';
import { eligibleExercises } from './filter';
import { initialLoad, prescribe } from './prescription';
import { exerciseWeight, type ScoreContext } from './scoring';
import { primaryMuscles } from './slots';
import type { GeneratedPlan, PlannedExercise } from './types';

/**
 * O que a troca precisa do plano: a entrada (perfil e ambiente de cada dia) e, por dia, os
 * exercícios com o papel. Serve o plano recém-gerado e o gravado (6c).
 */
export type SwapPlan = Pick<GeneratedPlan, 'generationInput'> & {
  days: readonly { exercises: readonly Pick<PlannedExercise, 'exerciseId' | 'role'>[] }[];
};

export type SwapResult = { ok: true; exercise: PlannedExercise } | { ok: false; message: string };

/**
 * "Trocar exercício" (6.4, GER-28): sorteia, com a semente, outro exercício do mesmo padrão de
 * movimento que tenha um músculo principal em comum, que passe no filtro obrigatório do ambiente
 * do dia e que ainda não esteja no dia. O plano não muda: quem chama decide aplicar a troca.
 */
export function swapExercise(
  plan: SwapPlan,
  dayIndex: number,
  position: number,
  catalog: Catalog,
  seed: string,
): SwapResult {
  const input = plan.generationInput;
  const day = plan.days[dayIndex];
  const current = day?.exercises[position];
  const exercise = current && catalog.exercises.find((e) => e.id === current.exerciseId);
  if (!day || !current || !exercise) return { ok: false, message: 'Exercício não encontrado.' };

  const dayEnvironment = input.dayEnvironments[dayIndex % input.dayEnvironments.length]!;
  const muscles = primaryMuscles(exercise, catalog);
  const inDay = new Set(day.exercises.map((e) => e.exerciseId));
  const candidates = eligibleExercises(catalog, dayEnvironment.environment, input).filter(
    (e) =>
      !inDay.has(e.id) &&
      e.movementPattern === exercise.movementPattern &&
      primaryMuscles(e, catalog).some((m) => muscles.includes(m)),
  );
  if (candidates.length === 0) {
    return { ok: false, message: 'Não há outro exercício parecido disponível neste ambiente.' };
  }

  const otherDays = new Set(
    plan.days.flatMap((d, i) => (i === dayIndex ? [] : d.exercises.map((e) => e.exerciseId))),
  );
  const ctx: ScoreContext = {
    catalog,
    environment: dayEnvironment.environment,
    input,
    usedThisWeek: otherDays,
    belowTarget: new Set(),
  };
  const chosen =
    createRandom(seed).pickWeighted(candidates, (e) => exerciseWeight(e, ctx)) ?? candidates[0]!;
  const prescription = prescribe(chosen, { ...input, role: current.role });
  const load = initialLoad(chosen, dayEnvironment, catalog, input.recordedLoads);
  return {
    ok: true,
    exercise: {
      exerciseId: chosen.id,
      role: current.role,
      prescription: { ...prescription, loadKg: load.loadKg },
      loadHint: load.hint,
      isLocked: false,
    },
  };
}
