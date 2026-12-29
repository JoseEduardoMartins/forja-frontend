/**
 * @jest-environment node
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

import journal from '../../src/data/local/migrations/meta/_journal.json';
import migrations from '../../src/data/local/migrations/migrations';
import { createLocalDb, MIGRATIONS_FOLDER } from '../support/local-db';

describe('migrações do SQLite', () => {
  it('SEG-09: o app embute exatamente os mesmos arquivos SQL que os testes aplicam', () => {
    expect(Object.keys(migrations.migrations)).toHaveLength(journal.entries.length);
    journal.entries.forEach((entry, i) => {
      const key = `m${String(i).padStart(4, '0')}`;
      const file = readFileSync(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), 'utf8');
      expect((migrations.migrations as Record<string, string>)[key]).toBe(file);
    });
  });

  it('SEG-09: um banco novo recebe todas as migrações, e abrir de novo não reaplica nenhuma', () => {
    const dir = mkdtempSync(join(tmpdir(), 'forja-db-'));
    try {
      const open = () => {
        const sqlite = new Database(join(dir, 'forja.db'));
        migrate(drizzle(sqlite), { migrationsFolder: MIGRATIONS_FOLDER });
        return sqlite;
      };
      const first = open();
      first.prepare(`insert into local_meta (key, value) values ('k', 'v')`).run();
      first.close();

      const again = open();
      expect(
        (again.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number }).n,
      ).toBe(journal.entries.length);
      expect(again.prepare('select value from local_meta').all()).toEqual([{ value: 'v' }]);
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('SEG-03 (aparelho): registro filho só aponta para um pai que existe no banco local', () => {
    const { sqlite } = createLocalDb();
    expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(() =>
      sqlite
        .prepare(
          `insert into workouts (id, user_id, plan_id, name, position, created_at, updated_at)
           values ('w1', 'u1', 'plano-que-nao-existe', 'Treino', 0, 'x', 'x')`,
        )
        .run(),
    ).toThrow(expect.objectContaining({ code: 'SQLITE_CONSTRAINT_FOREIGNKEY' }));
  });
});
