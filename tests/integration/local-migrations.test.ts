/**
 * @jest-environment node
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

  it('SEG-09: o banco da versão anterior, com dados, recebe a migração nova sem perder nada', () => {
    const dir = mkdtempSync(join(tmpdir(), 'forja-db-'));
    try {
      // A versão anterior: só a primeira migração.
      const previous = join(dir, 'previous');
      mkdirSync(join(previous, 'meta'), { recursive: true });
      const [first] = journal.entries;
      copyFileSync(
        join(MIGRATIONS_FOLDER, `${first!.tag}.sql`),
        join(previous, `${first!.tag}.sql`),
      );
      writeFileSync(
        join(previous, 'meta', '_journal.json'),
        JSON.stringify({ ...journal, entries: [first] }),
      );
      const file = join(dir, 'forja.db');
      const old = new Database(file);
      // Só as linhas que a migração toca; os pais não importam aqui.
      old.pragma('foreign_keys = OFF');
      migrate(drizzle(old), { migrationsFolder: previous });
      const ts = `'2027-01-01T10:00:00.000Z', '2027-01-01T10:00:00.000Z'`;
      old.exec(`
        insert into workout_sessions (id, user_id, workout_name_snapshot, status, started_at, created_at, updated_at)
        values ('s1', 'u1', 'Treino A', 'completed', '2027-01-01T09:00:00.000Z', ${ts});
        insert into progression_suggestions
          (id, user_id, workout_exercise_id, session_exercise_id, action, reason_code, algorithm_version, created_at, updated_at)
        values ('p1', 'u1', 'we1', 'se1', 'maintain', 'within_range', 'forja-prog/1', ${ts});
      `);
      old.close();

      const current = new Database(file);
      migrate(drizzle(current), { migrationsFolder: MIGRATIONS_FOLDER });
      expect(current.prepare('select id, status from workout_sessions').all()).toEqual([
        { id: 's1', status: 'completed' },
      ]);
      expect(current.prepare('select id, message from progression_suggestions').all()).toEqual([
        { id: 'p1', message: 'Sugestão criada antes de o motivo ser guardado.' },
      ]);
      expect(
        current
          .prepare(`select name from sqlite_master where type = 'index' and name = ?`)
          .get('workout_sessions_user_started'),
      ).toEqual({ name: 'workout_sessions_user_started' });
      current.close();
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
