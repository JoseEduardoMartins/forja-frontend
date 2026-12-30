import { unavailability, usableEquipment } from '../environment/availability';
import type { Catalog, Environment, Exercise } from '../types';
import { generatorConfig } from './config';
import type { GeneratorInput } from './types';

/**
 * Filtro obrigatório (6.2, etapa 1; continuação, 4): equipamento, quantidade, espaço, impacto,
 * limitações, dificuldade do nível e bloqueios. Nenhuma etapa seguinte relaxa este filtro (GER-16).
 */
export function eligibleExercises(
  catalog: Catalog,
  environment: Environment,
  input: Pick<GeneratorInput, 'level' | 'limitations' | 'blockedExerciseIds'>,
): Exercise[] {
  const usable = usableEquipment(environment, catalog.equipment);
  const maxDifficulty = generatorConfig.maxDifficulty[input.level];
  const blocked = new Set(input.blockedExerciseIds);
  const limitations = new Set<string>(input.limitations);
  return catalog.exercises.filter(
    (e) =>
      unavailability(e, environment, usable) === null &&
      !blocked.has(e.id) &&
      e.difficulty <= maxDifficulty &&
      !e.contraindications.some((c) => limitations.has(c)),
  );
}
