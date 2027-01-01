import type { LocalContext } from '../../src/data/local/context';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createSessionEnd } from '../../src/data/repositories/session-end';
import { createSessionsRepository, SessionError } from '../../src/data/repositories/sessions';
import { pendingItems } from '../../src/data/sync/outbox';
import type { WorkoutControls } from '../../src/domain/controls/schema';
import type { DayChange } from '../../src/domain/workout/environment-change';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { buildLocalContext, equipmentId } from '../builders/local-context';

const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');
const SQUAT = exerciseBySlug('bodyweight-squat');
const LUNGE = exerciseBySlug('reverse-lunge');
const SWING = exerciseBySlug('kettlebell-swing');

/**
 * Um dia na "Academia" (barra e banco, sem kettlebell) com supino (3 × 8–12, 40 kg, 90 s) e
 * flexão (3 × 8–12, 90 s), e a sessão desse dia em andamento.
 */
function setup(overrides: Partial<LocalContext> = {}) {
  const local = buildLocalContext(overrides);
  const environments = createEnvironmentsRepository(local.ctx);
  const gym = environments.create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('barbell'), quantity: 1 },
      { equipmentId: equipmentId('flat-bench') },
    ],
  });
  const plans = createPlansRepository(local.ctx);
  const day = plans.createManual({ days: 2, environmentId: gym.id }).workouts[0]!;
  const bench = plans.addExercise(
    day.id,
    BENCH.id,
    buildPrescription({ loadKg: 40, loadMode: 'total' }),
  );
  const pushUp = plans.addExercise(day.id, PUSH_UP.id, buildPrescription());
  const sessions = createSessionsRepository(local.ctx);
  const end = createSessionEnd(local.ctx);
  const session = sessions.start({ workoutId: day.id });
  const [benchInSession, pushUpInSession] = session.exercises;
  return {
    ...local,
    environments,
    plans,
    sessions,
    end,
    gym,
    day,
    bench,
    pushUp,
    session,
    benchInSession: benchInSession!,
    pushUpInSession: pushUpInSession!,
  };
}

const controls = (overrides: Partial<WorkoutControls> = {}): WorkoutControls => ({
  sets: 3,
  restSeconds: 90,
  tracksReps: true,
  tracksTime: false,
  tracksLoad: false,
  loadMode: null,
  repsMin: 8,
  repsMax: 12,
  durationMinS: null,
  durationMaxS: null,
  targetLoadKg: null,
  ...overrides,
});
const benchControls = (overrides: Partial<WorkoutControls> = {}) =>
  controls({ tracksLoad: true, loadMode: 'total', targetLoadKg: 40, ...overrides });

const planDay = (s: ReturnType<typeof setup>) =>
  s.plans.active()!.workouts.find((w) => w.id === s.day.id)!.exercises;

describe('pular exercício (EXE-14)', () => {
  it('EXE-14: pular marca o exercício, mantém as séries e vai à fila; voltar desmarca', () => {
    const s = setup();
    s.sessions.recordSet(s.benchInSession.id, 1, { reps: 10, durationS: null, loadKg: 40 });
    const before = pendingItems(s.db, 1000).length;
    s.sessions.skipExercise(s.benchInSession.id, true);
    const skipped = s.sessions.get(s.session.id)!.exercises[0]!;
    expect(skipped.skipped).toBe(true);
    expect(skipped.sets).toHaveLength(1);
    expect(s.sessions.get(s.session.id)!.exercises[1]!.skipped).toBe(false);
    expect(pendingItems(s.db, 1000).length).toBe(before + 1);

    s.sessions.skipExercise(s.benchInSession.id, false);
    expect(s.sessions.get(s.session.id)!.exercises[0]!.skipped).toBe(false);
  });

  it('EXE-14: pular de novo o que já está pulado não grava nada', () => {
    const s = setup();
    s.sessions.skipExercise(s.benchInSession.id, true);
    const before = pendingItems(s.db, 1000).length;
    s.sessions.skipExercise(s.benchInSession.id, true);
    expect(pendingItems(s.db, 1000).length).toBe(before);
  });

  it('EXE-14: mudar a prescrição de um exercício pulado não desfaz o pulo', () => {
    const s = setup();
    s.sessions.skipExercise(s.benchInSession.id, true);
    s.sessions.updatePrescription(s.benchInSession.id, benchControls({ sets: 4 }));
    const bench = s.sessions.get(s.session.id)!.exercises[0]!;
    expect(bench.skipped).toBe(true);
    expect(bench.prescription.sets).toBe(4);
  });

  it('SIN-09: sessão que terminou não aceita pulo', () => {
    const s = setup();
    s.end.finish(s.session.id);
    expect(() => s.sessions.skipExercise(s.benchInSession.id, true)).toThrow(SessionError);
  });
});

describe('concluir e atualizar o treino (decisão 118)', () => {
  it('EXE-08: a confirmação lista a prescrição mudada, a troca e o exercício adicionado', () => {
    const s = setup();
    s.sessions.updatePrescription(
      s.benchInSession.id,
      benchControls({ sets: 4, targetLoadKg: 45 }),
    );
    s.sessions.swapExercise(s.pushUpInSession.id, {
      exerciseId: SQUAT.id,
      prescription: controls({ sets: 2 }),
      isUnilateral: false,
    });
    s.sessions.addExercise(s.session.id, {
      exerciseId: LUNGE.id,
      prescription: controls({ restSeconds: 60 }),
      isUnilateral: true,
    });
    expect(s.end.preview(s.session.id)).toEqual({
      changes: [
        {
          sessionExerciseId: s.benchInSession.id,
          text: `${BENCH.name}: séries e carga (4 × 8–12, 45 kg, descanso de 1 min 30 s)`,
        },
        {
          sessionExerciseId: s.pushUpInSession.id,
          text: `Trocar ${PUSH_UP.name} por ${SQUAT.name} (2 × 8–12, descanso de 1 min 30 s)`,
        },
        {
          sessionExerciseId: expect.any(String),
          text: `Adicionar ${LUNGE.name} (3 × 8–12, descanso de 1 min)`,
        },
      ],
      blocked: [],
    });
  });

  it('EXE-08: concluir sem confirmar não muda o treino', () => {
    const s = setup();
    s.sessions.updatePrescription(s.benchInSession.id, benchControls({ sets: 4 }));
    s.sessions.addExercise(s.session.id, {
      exerciseId: LUNGE.id,
      prescription: controls(),
      isUnilateral: true,
    });
    const before = planDay(s);
    s.end.finish(s.session.id);
    expect(s.sessions.get(s.session.id)!.status).toBe('completed');
    expect(planDay(s)).toEqual(before);
  });

  it('EXE-08: "Atualizar o treino" grava no plano e conclui a sessão na mesma gravação', () => {
    const s = setup();
    s.sessions.updatePrescription(
      s.benchInSession.id,
      benchControls({ sets: 4, targetLoadKg: 45 }),
    );
    s.sessions.swapExercise(s.pushUpInSession.id, {
      exerciseId: SQUAT.id,
      prescription: controls({ sets: 2 }),
      isUnilateral: false,
    });
    const added = s.sessions.addExercise(s.session.id, {
      exerciseId: LUNGE.id,
      prescription: controls({ restSeconds: 60 }),
      isUnilateral: true,
    });
    let writes = 0;
    const end = createSessionEnd({ ...s.ctx, onWrite: () => (writes += 1) });
    end.finish(s.session.id, [s.benchInSession.id, s.pushUpInSession.id, added.id]);
    expect(writes).toBe(1);
    expect(s.sessions.get(s.session.id)!.status).toBe('completed');
    expect(
      planDay(s).map((e) => [e.id, e.exerciseId, e.sets, e.targetLoadKg, e.restS, e.position]),
    ).toEqual([
      [s.bench.id, BENCH.id, 4, 45, 90, 0],
      [s.pushUp.id, SQUAT.id, 2, null, 90, 1],
      [expect.any(String), LUNGE.id, 3, null, 60, 2],
    ]);
    const queued = pendingItems(s.db, 1000).map((i) => i.tableName);
    expect(queued).toEqual(expect.arrayContaining(['workout_exercises', 'workout_sessions']));
  });

  it('EXE-08: só vai o que foi confirmado', () => {
    const s = setup();
    s.sessions.updatePrescription(s.benchInSession.id, benchControls({ sets: 4 }));
    s.sessions.updatePrescription(s.pushUpInSession.id, controls({ sets: 5 }));
    s.end.finish(s.session.id, [s.pushUpInSession.id]);
    expect(planDay(s).map((e) => e.sets)).toEqual([3, 5]);
  });

  it('EXE-08: exercício pulado não vai, mesmo se vier na lista confirmada', () => {
    const s = setup();
    s.sessions.updatePrescription(s.benchInSession.id, benchControls({ sets: 4 }));
    s.sessions.skipExercise(s.benchInSession.id, true);
    expect(s.end.preview(s.session.id).changes).toEqual([]);
    s.end.finish(s.session.id, [s.benchInSession.id]);
    expect(planDay(s)[0]!.sets).toBe(3);
  });

  it('EXE-08: o que não dá para fazer no ambiente do treino fica fora, com o motivo', () => {
    const s = setup();
    const added = s.sessions.addExercise(s.session.id, {
      exerciseId: SWING.id,
      prescription: controls(),
      isUnilateral: false,
    });
    expect(s.end.preview(s.session.id)).toEqual({
      changes: [],
      blocked: [
        {
          sessionExerciseId: added.id,
          text: `${SWING.name} fica só nesta sessão: não dá para fazer em Academia.`,
        },
      ],
    });
    s.end.finish(s.session.id, [added.id]);
    expect(planDay(s).map((e) => e.exerciseId)).toEqual([BENCH.id, PUSH_UP.id]);
  });

  it('EXE-06: em outro lugar, o que veio adaptado não vai, nem mudado; o adicionado, sim', () => {
    const s = setup();
    s.sessions.abandon(s.session.id);
    const home = s.environments.create({ name: 'Casa', type: 'home' });
    const changes: DayChange[] = [
      {
        kind: 'replaced',
        fromExerciseId: BENCH.id,
        exerciseId: PUSH_UP.id,
        prescription: buildPrescription({ sets: 4 }),
        tier: 'same_pattern_and_muscle',
        loadHint: null,
      },
      {
        kind: 'kept',
        fromExerciseId: PUSH_UP.id,
        exerciseId: PUSH_UP.id,
        prescription: buildPrescription(),
        tier: null,
        loadHint: null,
      },
    ];
    const session = s.sessions.start({ workoutId: s.day.id, environmentId: home.id, changes });
    s.sessions.updatePrescription(session.exercises[0]!.id, controls({ sets: 5 }));
    s.sessions.updatePrescription(session.exercises[1]!.id, controls({ sets: 5 }));
    s.sessions.addExercise(session.id, {
      exerciseId: SQUAT.id,
      prescription: controls(),
      isUnilateral: false,
    });
    expect(s.end.preview(session.id).changes.map((c) => c.text)).toEqual([
      `Adicionar ${SQUAT.name} (3 × 8–12, descanso de 1 min 30 s)`,
    ]);
  });

  it('EXE-08: treino de um plano que foi trocado não recebe nada; a sessão conclui', () => {
    const s = setup();
    s.sessions.updatePrescription(s.benchInSession.id, benchControls({ sets: 4 }));
    s.plans.createManual({ days: 3, environmentId: s.gym.id });
    expect(s.end.preview(s.session.id)).toEqual({ changes: [], blocked: [] });
    s.end.finish(s.session.id, [s.benchInSession.id]);
    expect(s.sessions.get(s.session.id)!.status).toBe('completed');
  });

  it('EXE-08: concluir de novo não repete nada no treino', () => {
    const s = setup();
    const added = s.sessions.addExercise(s.session.id, {
      exerciseId: LUNGE.id,
      prescription: controls(),
      isUnilateral: true,
    });
    s.end.finish(s.session.id, [added.id]);
    const after = planDay(s);
    const queued = pendingItems(s.db, 1000).length;
    expect(() => s.end.finish(s.session.id, [added.id])).toThrow(SessionError);
    expect(planDay(s)).toEqual(after);
    expect(pendingItems(s.db, 1000).length).toBe(queued);
  });

  it('EXE-23: sessão descartada não conclui nem muda o treino', () => {
    const s = setup();
    const added = s.sessions.addExercise(s.session.id, {
      exerciseId: LUNGE.id,
      prescription: controls(),
      isUnilateral: true,
    });
    s.sessions.abandon(s.session.id);
    expect(() => s.end.finish(s.session.id, [added.id])).toThrow(SessionError);
    expect(s.sessions.get(s.session.id)!.status).toBe('abandoned');
    expect(planDay(s).map((e) => e.exerciseId)).toEqual([BENCH.id, PUSH_UP.id]);
  });
});
