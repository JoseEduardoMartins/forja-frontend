import type { SessionExerciseInput, SessionView } from '@/data/repositories/sessions';
import type { WorkoutControls } from '@/domain/controls/schema';
import type { DayEnvironment } from '@/domain/generator/types';
import { swapExercise, type SwapResult } from '@/domain/generator/swap';
import { environmentFromSnapshot } from '@/domain/tracking/snapshot';
import type { Catalog, Prescription } from '@/domain/types';
import { roleFor } from '@/domain/workout/items';
import type { LocalData } from '@/features/sync/LocalDataProvider';

type Repositories = LocalData['repositories'];

/**
 * O ambiente da sessão (decisões 110 e 119): os equipamentos copiados ao iniciar, com o espaço e o
 * impacto do ambiente gravado. Sessão sem cópia usa o ambiente do dia, como no plano.
 */
export function sessionEnvironment(
  repositories: Repositories,
  session: Pick<SessionView, 'environmentId' | 'environmentSnapshot'>,
): DayEnvironment | null {
  const day = repositories.generation.environment(session.environmentId);
  const copy = environmentFromSnapshot(session.environmentSnapshot);
  if (!copy) return day;
  const saved = session.environmentId ? repositories.environments.get(session.environmentId) : null;
  return {
    id: session.environmentId ?? day?.id ?? '',
    environment: {
      // Ambiente excluído depois de começar: espaço pequeno e sem impacto, o mais cuidadoso.
      space: saved ? (saved.space as 'small' | 'normal') : 'small',
      allowsImpact: saved ? saved.allowsImpact : false,
      equipment: copy.equipment,
    },
  };
}

/** A prescrição do domínio nos controles da sessão. */
export const sessionControls = (p: Prescription): WorkoutControls => ({
  sets: p.sets,
  restSeconds: p.restSeconds,
  tracksReps: p.reps !== null,
  tracksTime: p.seconds !== null,
  tracksLoad: p.loadMode !== null,
  loadMode: p.loadMode,
  repsMin: p.reps?.min ?? null,
  repsMax: p.reps?.max ?? null,
  durationMinS: p.seconds?.min ?? null,
  durationMaxS: p.seconds?.max ?? null,
  targetLoadKg: p.loadMode === null ? null : p.loadKg,
});

/** O exercício escolhido no formato que a sessão grava. */
export const sessionInput = (
  exerciseId: string,
  prescription: Prescription,
): SessionExerciseInput => ({
  exerciseId,
  prescription: sessionControls(prescription),
  isUnilateral: prescription.isUnilateral,
});

/**
 * "Trocar" durante a sessão (decisão 119): a mesma sugestão de "Trocar" do plano (decisão 99), no
 * ambiente da sessão, com uma semente nova a cada sorteio. Nada muda até "Usar este".
 */
export function proposeSessionSwap(
  repositories: Repositories,
  session: SessionView,
  index: number,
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
  const day = sessionEnvironment(repositories, session);
  if (!day) return { ok: false, message: 'Cadastre um ambiente para trocar exercícios.' };
  const byId = new Map(catalogs.all.exercises.map((e) => [e.id, e]));
  const current = byId.get(session.exercises[index]?.exerciseId ?? '');
  if (!current) return { ok: false, message: 'Exercício não encontrado.' };
  // O próprio exercício entra no catálogo só para ser achado; os substitutos vêm do global.
  const catalog = catalogs.global.exercises.some((e) => e.id === current.id)
    ? catalogs.global
    : { ...catalogs.global, exercises: [...catalogs.global.exercises, current] };
  return swapExercise(
    {
      generationInput: { ...input.input, dayEnvironments: [day] },
      days: [
        {
          exercises: session.exercises.map((e) => ({
            exerciseId: e.exerciseId,
            role: roleFor(byId.get(e.exerciseId) ?? { movementPattern: 'core' }),
          })),
        },
      ],
    },
    0,
    index,
    catalog,
    repositories.generation.newSeed(),
  );
}
