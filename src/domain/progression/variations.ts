import { unavailability, usableEquipment } from '../environment/availability';
import type { Exercise } from '../types';
import type { ProgressionOptions } from './types';

/**
 * Variação da mesma família, mais difícil ou mais fácil (continuação, 5): a de nível mais próximo
 * entre as possíveis no ambiente, sem bloqueio nem contraindicação. Variação indisponível é pulada
 * (PRO-28). O nível do usuário não limita: evoluir é justamente passar dele.
 */
export function familyVariation(
  exercise: Exercise,
  direction: 'harder' | 'easier',
  options: ProgressionOptions,
): Exercise | null {
  if (exercise.familyId === null || exercise.familyLevel === null) return null;
  const level = exercise.familyLevel;
  const usable = usableEquipment(options.environment, options.catalog.equipment);
  const candidates = options.catalog.exercises
    .filter(
      (e) =>
        e.familyId === exercise.familyId &&
        e.familyLevel !== null &&
        (direction === 'harder' ? e.familyLevel > level : e.familyLevel < level) &&
        unavailability(e, options.environment, usable) === null &&
        !options.blockedExerciseIds.includes(e.id) &&
        !e.contraindications.some((c) => options.limitations.includes(c)),
    )
    .sort((a, b) => a.familyLevel! - b.familyLevel!);
  return (direction === 'harder' ? candidates[0] : candidates.at(-1)) ?? null;
}
