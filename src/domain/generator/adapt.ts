import { unavailability, usableEquipment, type Unavailability } from '../environment/availability';
import { loadSource } from '../environment/loads';
import { createRandom } from '../random/seeded';
import type { Catalog, Environment, Exercise, Prescription } from '../types';
import { eligibleExercises } from './filter';
import { START_LIGHT_HINT } from './labels';
import { fitLoad, initialLoad, isEnvironmentBound, prescribe } from './prescription';
import { primaryMuscles } from './slots';
import type { GeneratorInput } from './types';

/** Um exercício do treino, como está gravado: o exercício e a prescrição. */
export type WorkoutItem = { exerciseId: string; prescription: Prescription };

/** O perfil que vale para escolher substitutos e o ambiente de hoje. */
export type AdaptContext = Pick<
  GeneratorInput,
  'goal' | 'level' | 'age' | 'limitations' | 'blockedExerciseIds' | 'recordedLoads'
> & { environmentId: string | null };

/** Por que o substituto foi escolhido, na ordem da continuação (4.2, EXE-07). */
export type SubstitutionTier = 'same_family' | 'same_pattern_and_muscle' | 'same_muscle';

export type AdaptedExercise = WorkoutItem & {
  /** O exercício do plano que esta linha cobre hoje. */
  originalExerciseId: string;
  status: 'kept' | 'replaced';
  tier: SubstitutionTier | null;
  loadHint: string | null;
};

export type OmittedExercise = { exerciseId: string; reason: Unavailability; message: string };

export type AdaptedWorkout = { exercises: AdaptedExercise[]; omitted: OmittedExercise[] };

/** Por que o exercício não dá neste lugar, em texto. */
export const UNAVAILABILITY_REASONS: Record<Unavailability, string> = {
  equipment: 'falta equipamento',
  space: 'falta espaço',
  impact: 'este lugar não permite saltos ou barulho',
};

/** Nível de família mais próximo; empate fica com o mais fácil. */
const byFamilyDistance = (from: Exercise) => (a: Exercise, b: Exercise) => {
  const distance = (e: Exercise) => Math.abs((e.familyLevel ?? 0) - (from.familyLevel ?? 0));
  return distance(a) - distance(b) || (a.familyLevel ?? 0) - (b.familyLevel ?? 0);
};

/**
 * "Treinar em outro lugar hoje" (continuação, 4.2): mantém os exercícios possíveis no ambiente e
 * troca os demais, nesta ordem: mesma família, mesmo padrão e músculo, mesmo músculo (EXE-07). O
 * substituto passa no filtro obrigatório e não repete no dia. Sem substituto, o exercício é
 * informado e omitido (EXE-17). Nada do treino recebido muda (EXE-06): o resultado é a prévia.
 */
export function adaptWorkout(
  workout: readonly WorkoutItem[],
  environment: Environment,
  catalog: Catalog,
  seed: string,
  context: AdaptContext,
): AdaptedWorkout {
  const random = createRandom(seed);
  const byId = new Map(catalog.exercises.map((e) => [e.id, e]));
  const usable = usableEquipment(environment, catalog.equipment);
  const pool = eligibleExercises(catalog, environment, context);
  const day = { id: context.environmentId, environment };

  // O que dá para fazer aqui fica, mesmo que tenha sido escolhido à mão (acima do nível, por exemplo).
  const blockers = workout.map((item) => {
    const exercise = byId.get(item.exerciseId);
    return exercise ? unavailability(exercise, environment, usable) : ('equipment' as const);
  });
  const used = new Set(workout.filter((_, i) => blockers[i] === null).map((w) => w.exerciseId));

  const exercises: AdaptedExercise[] = [];
  const omitted: OmittedExercise[] = [];
  workout.forEach((item, i) => {
    const original = byId.get(item.exerciseId);
    const blocker = blockers[i];
    if (original && blocker === null) {
      exercises.push({
        ...keep(item, original, day, catalog, context),
        originalExerciseId: item.exerciseId,
      });
      return;
    }

    const open = pool.filter((e) => !used.has(e.id) && e.id !== item.exerciseId);
    const muscles = original ? primaryMuscles(original, catalog) : [];
    const sharesMuscle = (e: Exercise) =>
      primaryMuscles(e, catalog).some((m) => muscles.includes(m));
    const tiers: [SubstitutionTier, Exercise[]][] = original
      ? [
          [
            'same_family',
            open
              .filter((e) => original.familyId !== null && e.familyId === original.familyId)
              .sort(byFamilyDistance(original)),
          ],
          [
            'same_pattern_and_muscle',
            open.filter((e) => e.movementPattern === original.movementPattern && sharesMuscle(e)),
          ],
          ['same_muscle', open.filter(sharesMuscle)],
        ]
      : [];
    const found = tiers.find(([, candidates]) => candidates.length > 0);
    if (!found) {
      const name = original?.name ?? 'Exercício';
      omitted.push({
        exerciseId: item.exerciseId,
        reason: blocker ?? 'equipment',
        message: `${name}: ${UNAVAILABILITY_REASONS[blocker ?? 'equipment']} e não há substituto neste lugar. Fica de fora hoje.`,
      });
      return;
    }
    const [tier, candidates] = found;
    const chosen =
      tier === 'same_family'
        ? candidates[0]!
        : (random.pickWeighted(candidates, () => 1) ?? candidates[0]!);
    used.add(chosen.id);
    const prescription = prescribe(chosen, { ...context, role: 'main' });
    const load = initialLoad(chosen, day, catalog, context.recordedLoads);
    exercises.push({
      exerciseId: chosen.id,
      originalExerciseId: item.exerciseId,
      status: 'replaced',
      tier,
      // Mantém o volume do plano; o resto vem da prescrição inicial do substituto.
      prescription: { ...prescription, sets: item.prescription.sets, loadKg: load.loadKg },
      loadHint: load.hint,
    });
  });
  return { exercises, omitted };
}

/** Exercício mantido: a mesma prescrição, com a carga ajustada ao que existe aqui. */
function keep(
  item: WorkoutItem,
  exercise: Exercise,
  day: { id: string | null; environment: Environment },
  catalog: Catalog,
  context: AdaptContext,
): Omit<AdaptedExercise, 'originalExerciseId'> {
  const base = { exerciseId: item.exerciseId, status: 'kept' as const, tier: null };
  const { loadKg } = item.prescription;
  if (!exercise.tracksLoad || loadKg === null) {
    return { ...base, prescription: { ...item.prescription }, loadHint: null };
  }
  const source = loadSource(exercise, day.environment, catalog);
  if (isEnvironmentBound(source, catalog)) {
    // Aparelho de outro lugar não serve de referência: vale só o histórico daqui (continuação, 5).
    const here = initialLoad(exercise, day, catalog, context.recordedLoads);
    return {
      ...base,
      prescription: { ...item.prescription, loadKg: here.loadKg },
      loadHint: here.hint,
    };
  }
  const fitted = fitLoad(loadKg, source);
  return {
    ...base,
    prescription: { ...item.prescription, loadKg: fitted },
    loadHint: fitted === null ? START_LIGHT_HINT : null,
  };
}

/** Um treino do plano ligado ao ambiente. */
export type LinkedWorkout = { workoutId: string; items: WorkoutItem[] };

/**
 * Ao editar os equipamentos de um ambiente (continuação, 4.2; AMB-10): os treinos ligados a ele
 * que ficaram com exercício indisponível, com a troca oferecida. Nada é aplicado: o app só muda o
 * treino depois da confirmação.
 */
export function environmentImpact(
  workouts: readonly LinkedWorkout[],
  environment: Environment,
  catalog: Catalog,
  seed: string,
  context: AdaptContext,
): { workoutId: string; adapted: AdaptedWorkout }[] {
  return workouts
    .map((w) => ({
      workoutId: w.workoutId,
      adapted: adaptWorkout(w.items, environment, catalog, `${seed}:${w.workoutId}`, context),
    }))
    .filter(
      ({ adapted }) =>
        adapted.omitted.length > 0 || adapted.exercises.some((e) => e.status === 'replaced'),
    );
}
