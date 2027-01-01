import { availableExercises, satisfiedOptions, usableEquipment } from '../environment/availability';
import { initialLoad, prescribe } from '../generator/prescription';
import type { DayEnvironment, ExerciseRole, GeneratorInput } from '../generator/types';
import type { Catalog, Environment, Equipment, Exercise, Prescription } from '../types';
import { CONTROL_DEFAULTS } from './edit';

/**
 * O papel de um exercício que já está no treino, pelo padrão de movimento, como nas vagas do
 * gerador: isolado, cardio, equilíbrio e mobilidade, ou principal.
 */
export function roleFor(exercise: Pick<Exercise, 'movementPattern'>): ExerciseRole {
  switch (exercise.movementPattern) {
    case 'isolation':
      return 'isolation';
    case 'cardio':
      return 'cardio';
    case 'mobility':
      return 'balance';
    default:
      return 'main';
  }
}

/** O descanso de um exercício adicionado sem perfil: 1 min. */
const FALLBACK_REST_SECONDS = 60;
/** As séries de um exercício adicionado sem perfil. */
const FALLBACK_SETS = 3;

/**
 * A prescrição de um exercício adicionado ao treino (decisão 91): a mesma do gerador para o perfil
 * e o papel, com a última carga registrada no ambiente do dia. Sem perfil completo, os controles
 * do catálogo com as faixas padrão da edição (decisão 94), 3 séries e 1 min de descanso.
 */
export function startingPrescription(
  exercise: Exercise,
  context: { input: GeneratorInput; day: DayEnvironment } | null,
  catalog: Pick<Catalog, 'equipment'>,
): { prescription: Prescription; loadHint: string | null } {
  if (context) {
    const { input, day } = context;
    const base = prescribe(exercise, { ...input, role: roleFor(exercise) });
    const load = initialLoad(exercise, day, catalog, input.recordedLoads);
    return { prescription: { ...base, loadKg: load.loadKg }, loadHint: load.hint };
  }
  return {
    prescription: {
      sets: FALLBACK_SETS,
      reps: exercise.tracksReps ? { ...CONTROL_DEFAULTS.reps } : null,
      seconds: exercise.tracksTime || !exercise.tracksReps ? { ...CONTROL_DEFAULTS.seconds } : null,
      loadKg: null,
      loadMode: exercise.tracksLoad ? exercise.loadMode : null,
      restSeconds: FALLBACK_REST_SECONDS,
      isUnilateral: exercise.isUnilateral,
    },
    loadHint: null,
  };
}

/**
 * O que dá para adicionar a um dia (decisões 91 e 100): os exercícios possíveis no ambiente do
 * dia, sem os bloqueados e os contraindicados para as limitações, em ordem alfabética. Sem
 * ambiente, todos os que não são bloqueados nem contraindicados.
 */
export function addableExercises(
  catalog: Catalog,
  environment: Environment | null,
  person: { blockedIds: readonly string[]; limitations: readonly string[] },
): Exercise[] {
  const blocked = new Set(person.blockedIds);
  const limitations = new Set(person.limitations);
  const pool = environment ? availableExercises(catalog, environment) : catalog.exercises;
  return pool
    .filter((e) => !blocked.has(e.id) && !e.contraindications.some((c) => limitations.has(c)))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Os objetos da casa que o exercício pode usar neste ambiente (AMB-16, decisão 97): os
 * improvisados confirmados de alguma combinação atendida. Vazio quando nenhuma combinação usa um.
 */
export function improvisedInUse(
  exercise: Exercise,
  environment: Environment,
  equipment: readonly Equipment[],
): Equipment[] {
  const usable = usableEquipment(environment, equipment);
  const ids = new Set(
    satisfiedOptions(exercise, usable).flatMap((group) => group.map((item) => item.equipmentId)),
  );
  return equipment.filter((e) => e.isImprovised && ids.has(e.id));
}

/** O alerta de segurança do exercício com objeto da casa (continuação, 3.1). */
export function improvisedWarning(items: readonly Pick<Equipment, 'name'>[]): string | null {
  if (items.length === 0) return null;
  const names = items.map((e) => e.name.toLowerCase());
  const list =
    names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} ou ${names.at(-1)}`;
  return `Use ${list} só se estiver firme, estável e suportar o seu peso.`;
}
