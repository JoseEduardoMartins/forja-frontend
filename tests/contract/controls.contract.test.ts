/**
 * @jest-environment node
 */
import { contentHash } from '../support/content-hash';
import { createLocalDb } from '../support/local-db';
import fixture from './fixtures/controls-cases.json';

// CTL-08 (SQLite): a tabela única de casos do forja-backend, aceita e recusada igual ao Postgres.
type Row = (typeof fixture.cases)[number]['row'];

const COLUMNS = [
  'sets',
  'tracks_reps',
  'tracks_time',
  'tracks_load',
  'load_mode',
  'reps_min',
  'reps_max',
  'duration_min_s',
  'duration_max_s',
  'target_load_kg',
  'rest_s',
] as const;

describe('CTL-08: controles no SQLite', () => {
  const { sqlite } = createLocalDb();
  const now = '2026-12-29T12:00:00.000Z';
  const exerciseId = '00000000-0000-4000-8000-000000000e01';
  sqlite
    .prepare(
      `insert into exercises (id, name, movement_pattern, difficulty, impact, tracks_reps, tracks_time, tracks_load, created_at, updated_at)
       values (?, 'Flexão', 'horizontal_push', 1, 'low', 1, 0, 0, ?, ?)`,
    )
    .run(exerciseId, now, now);
  sqlite
    .prepare(
      `insert into workout_plans (id, user_id, name, status, source, created_at, updated_at) values ('p1', 'u1', 'Plano', 'active', 'manual', ?, ?)`,
    )
    .run(now, now);
  sqlite
    .prepare(
      `insert into workouts (id, user_id, plan_id, name, position, created_at, updated_at) values ('w1', 'u1', 'p1', 'Treino A', 0, ?, ?)`,
    )
    .run(now, now);

  let n = 0;
  const insert = (row: Row) => {
    n += 1;
    const values = COLUMNS.map((c) => {
      const v = row[c];
      return typeof v === 'boolean' ? (v ? 1 : 0) : v;
    });
    sqlite
      .prepare(
        `insert into workout_exercises (id, user_id, workout_id, exercise_id, position, ${COLUMNS.join(', ')}, created_at, updated_at)
         values (?, 'u1', 'w1', ?, 0, ${COLUMNS.map(() => '?').join(', ')}, ?, ?)`,
      )
      .run(`we-${n}`, exerciseId, ...values, now, now);
  };

  it('CTL-08: a tabela de casos é a do backend (hash conferido)', () => {
    expect(contentHash(fixture)).toBe(fixture.hash);
  });

  it('CTL-08: a tabela de casos tem casos aceitos e recusados', () => {
    expect(fixture.cases.some((c) => c.valid)).toBe(true);
    expect(fixture.cases.some((c) => !c.valid)).toBe(true);
  });

  it.each(fixture.cases.map((c) => [`${c.rule}: ${c.description}`, c] as const))(
    '%s',
    (_title, c) => {
      if (c.valid) {
        expect(() => insert(c.row)).not.toThrow();
      } else {
        expect(() => insert(c.row)).toThrow(
          expect.objectContaining({ code: 'SQLITE_CONSTRAINT_CHECK' }),
        );
      }
    },
  );
});

// A mesma tabela no Zod do domínio: src/domain/controls/schema.test.ts.
