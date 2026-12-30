import type {
  ProgressionOptions,
  RecentSession,
  SessionSet,
} from '../../src/domain/progression/types';
import type {
  Catalog,
  Environment,
  EnvironmentEquipment,
  Exercise,
  Prescription,
} from '../../src/domain/types';
import { buildEnvironment, domainCatalog } from './domain';

/** Uma série: número = o valor do controle principal (repetições, ou tempo se só tempo). */
export type SetSpec =
  number | null | { reps?: number | null; s?: number | null; kg?: number | null; warmup?: boolean };

let seq = 0;

/** Exercício de uma sessão concluída, no esforço "Ideal", sem dor, no ambiente `env-a`. */
export function session(
  p: Prescription,
  sets: SetSpec[],
  overrides: Partial<Omit<RecentSession, 'sets' | 'prescription'>> = {},
): RecentSession {
  seq += 1;
  const built: SessionSet[] = sets.map((spec) => {
    if (spec === null) {
      return { isWarmup: false, reps: null, durationS: null, loadKg: null, completedAt: null };
    }
    if (typeof spec === 'number') {
      return {
        isWarmup: false,
        reps: p.reps ? spec : null,
        durationS: p.seconds ? (p.reps ? p.seconds.max : spec) : null,
        loadKg: p.loadMode ? p.loadKg : null,
        completedAt: '2027-03-01T10:00:00.000Z',
      };
    }
    return {
      isWarmup: spec.warmup ?? false,
      reps: spec.reps ?? null,
      durationS: spec.s ?? null,
      loadKg: spec.kg ?? null,
      completedAt: '2027-03-01T10:00:00.000Z',
    };
  });
  return {
    sessionExerciseId: `se-${seq}`,
    status: 'completed',
    finishedAt: '2027-03-01T11:00:00.000Z',
    environmentId: 'env-a',
    prescription: p,
    effort: 'right',
    hadPain: false,
    sets: built,
    ...overrides,
  };
}

/** Sessões da mais recente para a mais antiga, um dia entre cada. */
export function history(...sessions: RecentSession[]): RecentSession[] {
  return sessions.map((s, i) => ({
    ...s,
    finishedAt: `2027-03-${String(20 - i).padStart(2, '0')}T11:00:00.000Z`,
  }));
}

/** O ambiente com os itens da primeira combinação do exercício; `load` ajusta o item de carga. */
export function environmentFor(
  exercise: Exercise,
  load: Partial<EnvironmentEquipment> = {},
  extra: EnvironmentEquipment[] = [],
): Environment {
  const group = exercise.equipmentOptions[0] ?? [];
  const items = group.map((r, i) => ({
    equipmentId: r.equipmentId,
    quantity: r.minQuantity,
    availableLoadsKg: null,
    loadStepKg: null,
    maxLoadKg: null,
    safetyConfirmed: false,
    ...(i === 0 ? load : {}),
  }));
  return buildEnvironment([...items, ...extra]);
}

export function progressionOptions(
  exercise: Exercise,
  environment: Environment,
  overrides: Partial<ProgressionOptions> = {},
  catalog: Catalog = domainCatalog,
): ProgressionOptions {
  return {
    exercise,
    workoutExerciseId: 'we-1',
    catalog,
    environment,
    environmentId: 'env-a',
    sessionMinutes: 60,
    limitations: [],
    blockedExerciseIds: [],
    ...overrides,
  };
}
