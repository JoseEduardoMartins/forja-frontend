import { assessCoverage, type MuscleCoverage } from '../generator/coverage';
import type { Catalog, Environment, MuscleSlug } from '../types';
import { availableExercises } from './availability';
import { topEquipmentSuggestions } from './suggest-equipment';

export type EnvironmentSummary = {
  availableCount: number;
  coverage: MuscleCoverage[];
  good: MuscleSlug[];
  limited: MuscleSlug[];
  none: MuscleSlug[];
  /** Até 3 equipamentos que mais ampliariam as opções. */
  suggestedEquipmentIds: string[];
};

/**
 * O que o cadastro mostra em tempo real (AMB-14): exercícios disponíveis, músculos bem atendidos,
 * limitados e sem opção, e até 3 itens que mais ampliariam as opções.
 */
export function environmentSummary(catalog: Catalog, environment: Environment): EnvironmentSummary {
  const available = availableExercises(catalog, environment);
  const coverage = assessCoverage(catalog, environment, available);
  const by = (status: MuscleCoverage['status']) =>
    coverage.filter((c) => c.status === status).map((c) => c.muscle);
  return {
    availableCount: available.length,
    coverage,
    good: by('good'),
    limited: by('limited'),
    none: by('none'),
    suggestedEquipmentIds: topEquipmentSuggestions(catalog, environment),
  };
}
