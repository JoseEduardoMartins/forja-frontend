import { createCustomExercisesRepository } from '../../src/data/repositories/custom-exercises';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHistoryRepository, HISTORY_PAGE_SIZE } from '../../src/data/repositories/history';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createSessionsRepository } from '../../src/data/repositories/sessions';
import { buildPrescription, exerciseBySlug, muscleId } from '../builders/domain';
import { buildLocalContext, equipmentId } from '../builders/local-context';

const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');

/**
 * Relógio parado que o teste acerta com `at(instante)`; cada sessão de `train` começa 1 min depois
 * da anterior. Um dia na
 * "Academia" (barra e banco) com supino (3 × 8–12, 40 kg) e flexão (3 × 8–12).
 */
function setup() {
  let clock = Date.UTC(2027, 2, 10, 12);
  const local = buildLocalContext({
    now: () => new Date(clock).toISOString(),
  });
  const { ctx } = local;
  const gym = createEnvironmentsRepository(ctx).create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('barbell'), quantity: 1 },
      { equipmentId: equipmentId('flat-bench') },
    ],
  });
  const plans = createPlansRepository(ctx);
  const day = plans.createManual({ days: 2, environmentId: gym.id }).workouts[0]!;
  const bench = plans.addExercise(
    day.id,
    BENCH.id,
    buildPrescription({ loadKg: 40, loadMode: 'total' }),
  );
  plans.addExercise(day.id, PUSH_UP.id, buildPrescription());
  const sessions = createSessionsRepository(ctx);
  return {
    ...local,
    plans,
    day,
    bench,
    sessions,
    history: createHistoryRepository(ctx),
    at: (iso: string) => {
      clock = Date.parse(iso);
    },
    /** Uma sessão do dia com as cargas do supino, uma por série, concluída ou descartada. */
    train(loads: number[], end: 'finish' | 'abandon' = 'finish') {
      clock += 60_000;
      const session = sessions.start({ workoutId: day.id });
      loads.forEach((loadKg, i) =>
        sessions.recordSet(session.exercises[0]!.id, i + 1, { reps: 10, durationS: null, loadKg }),
      );
      if (end === 'finish') sessions.finish(session.id);
      else sessions.abandon(session.id);
      return session;
    },
  };
}

describe('lista do histórico (decisão 139)', () => {
  it('PERF-02: vem em páginas de 20, da mais recente para a mais antiga, até a última', () => {
    const s = setup();
    const ids = Array.from(
      { length: 45 },
      (_, i) => s.train([40], i % 3 === 0 ? 'abandon' : 'finish').id,
    );
    expect(HISTORY_PAGE_SIZE).toBe(20);

    const first = s.history.page();
    const second = s.history.page(first.next);
    const third = s.history.page(second.next);
    expect([first, second, third].map((p) => p.entries.length)).toEqual([20, 20, 5]);
    expect(third.next).toBeNull();
    const all = [first, second, third].flatMap((p) => p.entries.map((e) => e.id));
    expect(all).toEqual([...ids].reverse());
  });

  it('PERF-02: com 20 sessões exatas, a primeira página é a última', () => {
    const s = setup();
    Array.from({ length: 20 }, () => s.train([40]));
    const page = s.history.page();
    expect(page.entries).toHaveLength(20);
    expect(page.next).toBeNull();
  });

  it('EXE-24: sessões com o mesmo início não somem entre uma página e outra (decisão 139)', () => {
    const local = buildLocalContext({ now: () => '2027-03-10T12:00:00.000Z' });
    const env = createEnvironmentsRepository(local.ctx).create({
      name: 'Casa',
      type: 'home',
      isDefault: true,
      equipment: [],
    });
    const day = createPlansRepository(local.ctx).createManual({ days: 1, environmentId: env.id })
      .workouts[0]!;
    const sessions = createSessionsRepository(local.ctx);
    const ids = Array.from({ length: 25 }, () => {
      const started = sessions.start({ workoutId: day.id });
      sessions.finish(started.id);
      return started.id;
    });
    const history = createHistoryRepository(local.ctx);
    const first = history.page();
    const second = history.page(first.next);
    expect([...first.entries, ...second.entries].map((e) => e.id).sort()).toEqual([...ids].sort());
  });

  it('EXE-24: descartadas aparecem marcadas; a sessão em andamento fica de fora (decisão 139)', () => {
    const s = setup();
    const done = s.train([40]);
    const discarded = s.train([40], 'abandon');
    s.sessions.start({ workoutId: s.day.id });
    expect(s.history.page().entries.map((e) => [e.id, e.status])).toEqual([
      [discarded.id, 'abandoned'],
      [done.id, 'completed'],
    ]);
  });

  it('EXE-24: cada item traz o nome copiado, o ambiente, os exercícios e as séries feitas (decisão 139)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const benchEntry = session.exercises[0]!.id;
    s.sessions.recordSet(
      benchEntry,
      1,
      { reps: 10, durationS: null, loadKg: 20 },
      { warmup: true },
    );
    s.sessions.recordSet(benchEntry, 2, { reps: 10, durationS: null, loadKg: 40 });
    s.sessions.recordSet(benchEntry, 3, { reps: 10, durationS: null, loadKg: 40 });
    s.sessions.finish(session.id);
    s.plans.setWorkoutEnvironment(s.day.id, null);
    expect(s.history.page().entries).toEqual([
      expect.objectContaining({
        workoutName: s.day.name,
        environmentName: 'Academia',
        exercises: 2,
        workingSets: 2,
      }),
    ]);
  });
});

describe('calendário (decisão 139)', () => {
  it('EXE-25: marca os dias com sessão concluída pela data de São Paulo (decisão 139)', () => {
    const s = setup();
    s.at('2027-03-01T02:30:00.000Z'); // 28/02, 23h30 em São Paulo
    s.train([40]);
    s.at('2027-03-03T12:00:00.000Z');
    s.train([40]);
    s.at('2027-03-03T20:00:00.000Z'); // o mesmo dia, duas vezes
    s.train([40]);
    s.at('2027-03-05T12:00:00.000Z');
    s.train([40], 'abandon');
    s.at('2027-04-01T02:00:00.000Z'); // 31/03, 23h em São Paulo
    s.train([40]);

    expect(s.history.trainedDays('2027-03')).toEqual(['2027-03-03', '2027-03-31']);
    expect(s.history.trainedDays('2027-02')).toEqual(['2027-02-28']);
  });
});

describe('detalhe e gráfico', () => {
  it('EXE-09: exercício próprio desativado depois continua no detalhe com o nome da sessão', () => {
    const s = setup();
    const custom = createCustomExercisesRepository(s.ctx);
    const id = custom.create({
      name: 'Elevação de quadril no sofá',
      instructions: 'Costas no sofá, pés no chão.',
      movementPattern: 'hinge',
      difficulty: 1,
      impact: 'low',
      tracksReps: true,
      tracksTime: false,
      tracksLoad: false,
      loadMode: 'added',
      muscles: [{ muscleGroupId: muscleId('glutes'), role: 'primary' }],
      equipmentIds: [],
      contraindications: [],
    });
    s.plans.addExercise(s.day.id, id, buildPrescription());
    const session = s.sessions.start({ workoutId: s.day.id });
    const entry = session.exercises.find((e) => e.exerciseId === id)!;
    s.sessions.recordSet(entry.id, 1, { reps: 10, durationS: null, loadKg: null });
    s.sessions.finish(session.id);
    custom.remove(id);

    const detail = s.history.detail(session.id)!;
    expect(detail.session.exercises.find((e) => e.exerciseId === id)).toMatchObject({
      exerciseNameSnapshot: 'Elevação de quadril no sofá',
      sets: [expect.objectContaining({ reps: 10 })],
    });
    expect(s.history.series(id)).toEqual({
      kind: 'reps',
      points: [expect.objectContaining({ sessionId: session.id, value: 10 })],
    });
  });

  it('EXE-19: o detalhe da sessão concluída traz duração, séries e o recorde', () => {
    const s = setup();
    s.train([40, 40]);
    s.at('2027-03-12T18:00:00.000Z');
    const session = s.sessions.start({ workoutId: s.day.id });
    [42.5, 42.5, 40].forEach((loadKg, i) =>
      s.sessions.recordSet(session.exercises[0]!.id, i + 1, { reps: 10, durationS: null, loadKg }),
    );
    s.at('2027-03-12T18:45:30.000Z');
    s.sessions.finish(session.id);

    const { summary } = s.history.detail(session.id)!;
    expect(summary).toEqual({
      durationSeconds: 45 * 60 + 30,
      workingSets: 3,
      warmupSets: 0,
      skippedExercises: 0,
      records: [
        {
          exerciseId: BENCH.id,
          name: 'Supino reto com barra',
          kind: 'load',
          value: 42.5,
          previous: 40,
        },
      ],
    });
  });

  it('EXE-19: sessão descartada não tem resumo', () => {
    const s = setup();
    const session = s.train([40], 'abandon');
    expect(s.history.detail(session.id)).toMatchObject({ summary: null });
  });

  it('EXE-18: o gráfico do supino mostra a maior carga de cada sessão concluída, em ordem', () => {
    const s = setup();
    const a = s.train([40, 42.5]);
    s.train([50], 'abandon');
    const b = s.train([45, 40]);
    expect(s.history.series(BENCH.id)).toEqual({
      kind: 'load',
      points: [
        expect.objectContaining({ sessionId: a.id, value: 42.5 }),
        expect.objectContaining({ sessionId: b.id, value: 45 }),
      ],
    });
  });

  it('EXE-18: exercício nunca feito não tem gráfico', () => {
    const s = setup();
    expect(s.history.series(PUSH_UP.id)).toBeNull();
  });
});
