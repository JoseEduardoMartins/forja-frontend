import { loadSource, type LoadSource } from '../environment/loads';
import { midpoint } from '../tracking/execution-time';
import type { Catalog, ExperienceLevel, Exercise, Goal, Prescription, Range } from '../types';
import { generatorConfig } from './config';
import { START_LIGHT_HINT } from './labels';
import type { DayEnvironment, ExerciseRole, RecordedLoad } from './types';

const config = generatorConfig;

export type PrescriptionContext = {
  goal: Goal;
  level: ExperienceLevel;
  age: number;
  role: ExerciseRole;
};

const fixed = (n: number): Range => ({ min: n, max: n });

/** Decisão 7: iniciante e 60+ usam o menor número, intermediário o meio, avançado o maior. */
function setsFor(range: Range, level: ExperienceLevel, older: boolean): number {
  if (older || level === 'beginner') return range.min;
  if (level === 'advanced') return range.max;
  return Math.floor(midpoint(range));
}

/**
 * Prescrição inicial (6.3), sem carga: séries, faixas e descanso pelos controles do exercício, o
 * objetivo, o nível e a idade. Controle desligado fica `null` (CTL-02).
 */
export function prescribe(exercise: Exercise, ctx: PrescriptionContext): Prescription {
  const older = ctx.age >= config.olderAdultAge;
  const table = config.prescription[ctx.goal];
  const isCardio = exercise.movementPattern === 'cardio';
  const timeOnly = exercise.tracksTime && !exercise.tracksReps;

  let reps: Range | null = null;
  let seconds: Range | null = null;
  if (exercise.tracksReps && exercise.tracksTime) {
    reps = { ...config.isometricWithReps.reps };
    seconds = { ...config.isometricWithReps.seconds };
  } else if (exercise.tracksReps) {
    // Iniciante e 60+ nunca abaixo de 8 repetições; a força deles fica em 8–10 (decisão 6).
    reps =
      (older || ctx.level === 'beginner') && table.reps.min < config.minRepsSafe
        ? { ...config.strengthSafeReps }
        : { ...table.reps };
  } else if (isCardio) {
    seconds = fixed(config.cardioSeconds[ctx.level === 'beginner' ? 'beginner' : 'other']);
  } else {
    seconds = { ...config.isometricSeconds[ctx.level === 'beginner' ? 'beginner' : 'other'] };
  }

  const cardioBlock = isCardio && timeOnly;
  const sets = cardioBlock ? config.cardioSets : setsFor(table.sets, ctx.level, older);
  const rest = cardioBlock
    ? config.cardioRestSeconds
    : (exercise.isCompound ? table.rest.max : table.rest.min) +
      (older ? config.olderAdultExtraRestSeconds : 0);

  return {
    sets,
    reps,
    seconds,
    loadKg: null,
    loadMode: exercise.tracksLoad ? exercise.loadMode : null,
    restSeconds: rest,
    isUnilateral: exercise.isUnilateral,
  };
}

/** Máquinas e polias variam de um lugar para outro: a carga só vale no mesmo ambiente. */
export function isEnvironmentBound(
  source: LoadSource | null,
  catalog: Pick<Catalog, 'equipment'>,
): boolean {
  const category = catalog.equipment.find((e) => e.id === source?.equipmentId)?.category;
  return (
    category !== undefined &&
    (config.environmentBoundLoadCategories as readonly string[]).includes(category)
  );
}

/**
 * Ajusta uma carga ao que o ambiente tem (GER-32): nunca acima do máximo e, com lista de pesos, o
 * maior peso da lista que não passa dela (ou o menor da lista). Sem peso cabível, fica vazia.
 */
export function fitLoad(loadKg: number, source: LoadSource | null): number | null {
  const max = source?.maxKg ?? Infinity;
  const target = Math.min(loadKg, max);
  const list = source?.availableLoadsKg?.filter((kg) => kg <= max) ?? null;
  if (list === null) return target;
  if (list.length === 0) return null;
  const below = list.filter((kg) => kg <= target);
  return below.length > 0 ? below.at(-1)! : list[0]!;
}

/**
 * Carga inicial (6.3, GER-22): a última registrada, ajustada ao que o ambiente tem (GER-32).
 * Máquinas e polias só aproveitam cargas do mesmo ambiente. Sem histórico, fica vazia, com a
 * orientação.
 */
export function initialLoad(
  exercise: Exercise,
  day: DayEnvironment,
  catalog: Pick<Catalog, 'equipment'>,
  recorded: readonly RecordedLoad[],
): { loadKg: number | null; hint: string | null } {
  if (!exercise.tracksLoad) return { loadKg: null, hint: null };
  const source = loadSource(exercise, day.environment, catalog);
  const bound = isEnvironmentBound(source, catalog);
  const last = recorded
    .filter((r) => r.exerciseId === exercise.id && (!bound || r.environmentId === day.id))
    .reduce<RecordedLoad | null>((a, r) => (!a || r.recordedAt > a.recordedAt ? r : a), null);
  const loadKg = last ? fitLoad(last.loadKg, source) : null;
  return { loadKg, hint: loadKg === null ? START_LIGHT_HINT : null };
}
