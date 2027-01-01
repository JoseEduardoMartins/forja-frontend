import { rowPrescription, type PlanWorkout } from '@/data/repositories/plans';
import { adaptWorkout, type AdaptContext } from '@/domain/generator/adapt';
import type { Catalog, Environment } from '@/domain/types';
import { dayChanges, type DayChange } from '@/domain/workout/environment-change';
import type { LocalData } from '@/features/sync/LocalDataProvider';

type Repositories = LocalData['repositories'];

export type DayProposal = { ok: true; changes: DayChange[] } | { ok: false; message: string };

const NEEDS_PROFILE = 'Complete os seus dados no Perfil para trocar o ambiente.';

/**
 * O perfil para escolher substitutos e o catálogo: o global e, só para serem achados, os
 * exercícios próprios que estão no treino (o gerador não os usa, decisão 92).
 */
function setup(repositories: Repositories, userId: string, workouts: readonly PlanWorkout[]) {
  const input = repositories.generation.input();
  if (!input.ok) return null;
  const { goal, level, age, limitations, blockedExerciseIds, recordedLoads } = input.input;
  const global = repositories.catalog.domainCatalog();
  const all = repositories.catalog.domainCatalog({ ownerId: userId, includeInactive: true });
  const inGlobal = new Set(global.exercises.map((e) => e.id));
  const used = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)));
  const catalog: Catalog = {
    ...global,
    exercises: [
      ...global.exercises,
      ...all.exercises.filter((e) => used.has(e.id) && !inGlobal.has(e.id)),
    ],
  };
  const context = (environmentId: string): AdaptContext => ({
    goal,
    level,
    age,
    limitations,
    blockedExerciseIds,
    recordedLoads,
    environmentId,
  });
  return { catalog, context };
}

function changesFor(
  workout: PlanWorkout,
  environment: Environment,
  environmentId: string,
  base: NonNullable<ReturnType<typeof setup>>,
  seed: string,
): DayChange[] {
  const unilateral = new Map(base.catalog.exercises.map((e) => [e.id, e.isUnilateral]));
  const items = workout.exercises.map((row) => ({
    exerciseId: row.exerciseId,
    prescription: rowPrescription(row, unilateral.get(row.exerciseId) ?? false),
  }));
  const adapted = adaptWorkout(items, environment, base.catalog, seed, base.context(environmentId));
  return dayChanges(items, adapted);
}

/** O que muda no dia se ele passar para outro ambiente (decisão 95). Nada é gravado aqui. */
export function proposeDayEnvironment(
  repositories: Repositories,
  userId: string,
  workout: PlanWorkout,
  environmentId: string,
): DayProposal {
  const day = repositories.generation.environment(environmentId);
  if (!day || day.id !== environmentId) return { ok: false, message: 'Ambiente não encontrado.' };
  const base = setup(repositories, userId, [workout]);
  if (!base) return { ok: false, message: NEEDS_PROFILE };
  return {
    ok: true,
    changes: changesFor(
      workout,
      day.environment,
      environmentId,
      base,
      repositories.generation.newSeed(),
    ),
  };
}

/**
 * Ao salvar os equipamentos de um ambiente (AMB-10): os treinos do plano ativo neste ambiente que
 * ficariam com exercício indisponível, com as trocas. `null` quando não dá para calcular (perfil
 * incompleto): aí o ambiente salva sem mexer no treino.
 */
export function proposeEnvironmentImpact(
  repositories: Repositories,
  userId: string,
  environmentId: string,
  environment: Environment,
): { workout: PlanWorkout; changes: DayChange[] }[] | null {
  const linked = (repositories.plans.active()?.workouts ?? []).filter(
    (w) => w.environmentId === environmentId && w.exercises.length > 0,
  );
  if (linked.length === 0) return [];
  const base = setup(repositories, userId, linked);
  if (!base) return null;
  const seed = repositories.generation.newSeed();
  return linked
    .map((workout) => ({
      workout,
      changes: changesFor(workout, environment, environmentId, base, `${seed}:${workout.id}`),
    }))
    .filter(({ changes }) => changes.some((c) => c.kind !== 'kept'));
}
