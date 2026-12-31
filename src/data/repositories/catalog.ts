import { isNull } from 'drizzle-orm';

import type { LocalDb } from '../local/catalog';
import { muscleGroups } from '../local/schema';

export type MuscleGroupOption = { id: string; slug: string; name: string };

/** Leituras do catálogo global no aparelho (embutido e atualizado pela sincronização). */
export function createCatalogRepository(db: LocalDb) {
  return {
    /** Grupos musculares ativos, em ordem alfabética do nome em português. */
    muscleGroups(): MuscleGroupOption[] {
      return db
        .select({ id: muscleGroups.id, slug: muscleGroups.slug, name: muscleGroups.name })
        .from(muscleGroups)
        .where(isNull(muscleGroups.deletedAt))
        .all()
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    },
  };
}
