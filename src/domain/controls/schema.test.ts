import fixture from '../../../tests/contract/fixtures/controls-cases.json';
import { workoutControlsSchema } from './schema';

// CTL-08 (Zod): a tabela única de casos do forja-backend, a mesma do Postgres e do SQLite.
type Row = (typeof fixture.cases)[number]['row'];

describe('CTL-08: controles no schema Zod do domínio', () => {
  const toDomain = (row: Row) => ({
    sets: row.sets,
    restSeconds: row.rest_s,
    tracksReps: row.tracks_reps,
    tracksTime: row.tracks_time,
    tracksLoad: row.tracks_load,
    loadMode: row.load_mode,
    repsMin: row.reps_min,
    repsMax: row.reps_max,
    durationMinS: row.duration_min_s,
    durationMaxS: row.duration_max_s,
    targetLoadKg: row.target_load_kg,
  });

  it.each(fixture.cases.map((c) => [`${c.rule}: ${c.description}`, c] as const))(
    '%s',
    (_title, c) => {
      expect(workoutControlsSchema.safeParse(toDomain(c.row)).success).toBe(c.valid);
    },
  );
});
