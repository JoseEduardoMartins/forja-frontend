/**
 * @jest-environment node
 */
import { performance } from 'node:perf_hooks';

import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHistoryRepository } from '../../src/data/repositories/history';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { buildLocalContext } from '../builders/local-context';

// PERF-02: meta inicial de 50 ms para abrir uma página do histórico com 1.000 sessões gravadas.
const TARGET_MS = 50;
const SESSIONS = 1000;

it('PERF-02: com 1.000 sessões, cada página lê 20 pelo índice, em até 50 ms', () => {
  const local = buildLocalContext();
  const { ctx, sqlite } = local;
  const env = createEnvironmentsRepository(ctx).create({
    name: 'Casa',
    type: 'home',
    isDefault: true,
    equipment: [],
  });
  const plans = createPlansRepository(ctx);
  const day = plans.createManual({ days: 1, environmentId: env.id }).workouts[0]!;
  plans.addExercise(day.id, exerciseBySlug('push-up').id, buildPrescription());
  plans.addExercise(day.id, exerciseBySlug('bodyweight-squat').id, buildPrescription());
  const sessions = createSessionsRepository(ctx);
  for (let i = 0; i < SESSIONS; i++) {
    const session = sessions.start({ workoutId: day.id });
    for (const entry of session.exercises) {
      [1, 2, 3].forEach((n) =>
        sessions.recordSet(entry.id, n, { reps: 10, durationS: null, loadKg: null }),
      );
    }
    sessions.finish(session.id);
  }

  // A consulta das páginas, como o repositório a faz, percorre o índice sem ordenar tudo.
  const statements: string[] = [];
  const prepare = sqlite.prepare.bind(sqlite);
  sqlite.prepare = ((source: string) => {
    statements.push(source);
    return prepare(source);
  }) as typeof sqlite.prepare;
  const history = createHistoryRepository(ctx);
  history.page();
  sqlite.prepare = prepare;
  const pageQuery = statements.find((q) => /from "workout_sessions"/.test(q) && /limit/.test(q))!;
  const plan = sqlite
    .prepare(`explain query plan ${pageQuery}`)
    .all(...Array.from({ length: (pageQuery.match(/\?/g) ?? []).length }, () => 'x'))
    .map((r) => (r as { detail: string }).detail)
    .join('\n');
  expect(plan).toContain('workout_sessions_user_started');
  expect(plan).not.toContain('TEMP B-TREE');

  let cursor = null as ReturnType<typeof history.page>['next'];
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const page = history.page(cursor);
    times.push(performance.now() - start);
    expect(page.entries).toHaveLength(20);
    cursor = page.next;
  }
  const worst = Math.max(...times);
  process.stdout.write(`PERF-02: ${SESSIONS} sessões, pior de 5 páginas: ${worst.toFixed(1)} ms\n`);
  expect(worst).toBeLessThanOrEqual(TARGET_MS);
});
