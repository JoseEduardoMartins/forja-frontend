/**
 * @jest-environment node
 */
import { count, eq } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import { applyEmbeddedCatalog, EMBEDDED_CATALOG_VERSION } from '../../src/data/local/catalog';
import catalog from '../../src/data/local/catalog.json';
import * as schema from '../../src/data/local/schema';
import { createLocalDb } from '../support/local-db';

const total = (db: ReturnType<typeof createLocalDb>['db'], table: SQLiteTable) =>
  db.select({ n: count() }).from(table).get()?.n;

describe('catálogo embutido no SQLite', () => {
  it('CAT-06: carrega o catálogo inteiro com os mesmos IDs do servidor', () => {
    const { db } = createLocalDb();
    expect(applyEmbeddedCatalog(db)).toBe(true);
    expect(total(db, schema.exercises)).toBe(catalog.exercises.length);
    expect(total(db, schema.muscleGroups)).toBe(catalog.muscleGroups.length);
    expect(total(db, schema.equipment)).toBe(catalog.equipment.length);
    expect(total(db, schema.exerciseMuscles)).toBe(
      catalog.exercises.reduce((n, x) => n + x.muscles.length, 0),
    );
    expect(total(db, schema.exerciseEquipment)).toBe(
      catalog.exercises.reduce((n, x) => n + x.equipmentOptions.flat().length, 0),
    );
    const plank = catalog.exercises.find((x) => x.slug === 'plank')!;
    expect(
      db.select().from(schema.exercises).where(eq(schema.exercises.slug, 'plank')).get(),
    ).toMatchObject({
      id: plank.id,
      tracksReps: true,
      tracksTime: true,
      tracksLoad: false,
      ownerId: null,
    });
  });

  it('CAT-07: aplicar de novo a mesma versão não muda nada', () => {
    const { db } = createLocalDb();
    applyEmbeddedCatalog(db);
    expect(applyEmbeddedCatalog(db)).toBe(false);
    expect(total(db, schema.exercises)).toBe(catalog.exercises.length);
    expect(db.select().from(schema.localMeta).all()).toEqual([
      { key: 'embedded_catalog_version', value: String(EMBEDDED_CATALOG_VERSION) },
    ]);
  });

  it('SIN-25: não sobrescreve um exercício que já veio da sincronização', () => {
    const { db } = createLocalDb();
    applyEmbeddedCatalog(db);
    db.update(schema.exercises)
      .set({ name: 'Nome do servidor', updatedAt: '2027-01-10T10:00:00.123456+00:00' })
      .where(eq(schema.exercises.slug, 'push-up'))
      .run();
    db.delete(schema.localMeta).run();
    expect(applyEmbeddedCatalog(db)).toBe(true);
    expect(
      db.select().from(schema.exercises).where(eq(schema.exercises.slug, 'push-up')).get()?.name,
    ).toBe('Nome do servidor');
  });
});
