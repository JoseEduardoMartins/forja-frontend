import { availableExercises } from '../environment/availability';
import { matchesSearch } from '../environment/form';
import type { Catalog, Environment, Exercise, MovementPattern } from '../types';

/**
 * Busca e filtros do catálogo (6.6, decisão 102). Músculo vale como principal ou secundário;
 * "disponível neste ambiente" usa a mesma disponibilidade do gerador.
 */
export type CatalogFilters = {
  query: string;
  muscleGroupId: string | null;
  pattern: MovementPattern | null;
  environment: Environment | null;
};

export const NO_FILTERS: CatalogFilters = {
  query: '',
  muscleGroupId: null,
  pattern: null,
  environment: null,
};

export function browseCatalog(catalog: Catalog, filters: CatalogFilters): Exercise[] {
  const pool = filters.environment
    ? availableExercises(catalog, filters.environment)
    : catalog.exercises;
  return pool
    .filter(
      (e) =>
        matchesSearch(e.name, filters.query) &&
        (filters.pattern === null || e.movementPattern === filters.pattern) &&
        (filters.muscleGroupId === null ||
          e.muscles.some((m) => m.muscleGroupId === filters.muscleGroupId)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
