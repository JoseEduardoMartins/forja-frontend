import { eq } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import embedded from './catalog.json';
import * as schema from './schema';

/** Qualquer banco Drizzle síncrono com este schema (expo-sqlite no app, better-sqlite3 nos testes). */
export type LocalDb = BaseSQLiteDatabase<'sync', unknown, typeof schema>;

export const EMBEDDED_CATALOG_VERSION: number = embedded.version;

const CATALOG_VERSION_KEY = 'embedded_catalog_version';

/**
 * Data das linhas que vêm do catálogo embutido: anterior a qualquer alteração do servidor, para
 * que a versão recebida pela sincronização sempre seja tratada como mais nova.
 */
const EMBEDDED_TIMESTAMP = '1970-01-01T00:00:00.000Z';

/**
 * Carrega no SQLite o catálogo global que vem embutido no app, com os mesmos IDs do servidor
 * (continuação, seção 2.2). Só acrescenta o que falta: uma linha que já existe (porque veio de uma
 * versão anterior ou da sincronização) nunca é sobrescrita aqui; atualizações chegam pela
 * sincronização. Devolve false quando esta versão já tinha sido aplicada.
 */
export function applyEmbeddedCatalog(db: LocalDb): boolean {
  return db.transaction((tx) => {
    const applied = tx
      .select({ value: schema.localMeta.value })
      .from(schema.localMeta)
      .where(eq(schema.localMeta.key, CATALOG_VERSION_KEY))
      .get();
    if (applied && Number(applied.value) >= embedded.version) {
      return false;
    }

    const stamp = { createdAt: EMBEDDED_TIMESTAMP, updatedAt: EMBEDDED_TIMESTAMP };
    for (const m of embedded.muscleGroups) {
      tx.insert(schema.muscleGroups)
        .values({ id: m.id, slug: m.slug, name: m.name, ...stamp })
        .onConflictDoNothing()
        .run();
    }
    for (const e of embedded.equipment) {
      tx.insert(schema.equipment)
        .values({
          id: e.id,
          slug: e.slug,
          name: e.name,
          category: e.category,
          isImprovised: e.isImprovised,
          defaultLoadStepKg: e.defaultLoadStepKg,
          ...stamp,
        })
        .onConflictDoNothing()
        .run();
    }
    for (const f of embedded.families) {
      tx.insert(schema.exerciseFamilies)
        .values({ id: f.id, slug: f.slug, name: f.name, ...stamp })
        .onConflictDoNothing()
        .run();
    }
    for (const x of embedded.exercises) {
      tx.insert(schema.exercises)
        .values({
          id: x.id,
          ownerId: null,
          slug: x.slug,
          name: x.name,
          instructions: x.instructions,
          movementPattern: x.movementPattern,
          difficulty: x.difficulty,
          impact: x.impact,
          isCompound: x.isCompound,
          isUnilateral: x.isUnilateral,
          tracksReps: x.tracksReps,
          tracksTime: x.tracksTime,
          tracksLoad: x.tracksLoad,
          loadMode: x.loadMode,
          spaceRequired: x.spaceRequired,
          prefersMat: x.prefersMat,
          familyId: x.familyId,
          familyLevel: x.familyLevel,
          isActive: true,
          ...stamp,
        })
        .onConflictDoNothing()
        .run();
      for (const m of x.muscles) {
        tx.insert(schema.exerciseMuscles)
          .values({ exerciseId: x.id, muscleGroupId: m.muscleGroupId, role: m.role, ...stamp })
          .onConflictDoNothing()
          .run();
      }
      for (const item of x.equipmentOptions.flat()) {
        tx.insert(schema.exerciseEquipment)
          .values({
            exerciseId: x.id,
            optionGroup: item.optionGroup,
            equipmentId: item.equipmentId,
            minQuantity: item.minQuantity,
            ...stamp,
          })
          .onConflictDoNothing()
          .run();
      }
      for (const bodyArea of x.contraindications) {
        tx.insert(schema.exerciseContraindications)
          .values({ exerciseId: x.id, bodyArea, ...stamp })
          .onConflictDoNothing()
          .run();
      }
    }

    tx.insert(schema.localMeta)
      .values({ key: CATALOG_VERSION_KEY, value: String(embedded.version) })
      .onConflictDoUpdate({
        target: schema.localMeta.key,
        set: { value: String(embedded.version) },
      })
      .run();
    return true;
  });
}
