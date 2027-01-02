import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { applyEmbeddedCatalog } from '../../src/data/local/catalog';
import type { LocalContext } from '../../src/data/local/context';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createPlansRepository } from '../../src/data/repositories/plans';
import { createSessionsRepository, SessionError } from '../../src/data/repositories/sessions';
import { pendingItems } from '../../src/data/sync/outbox';
import type { WorkoutControls } from '../../src/domain/controls/schema';
import type { DayChange } from '../../src/domain/workout/environment-change';
import { buildPrescription, exerciseBySlug } from '../builders/domain';
import { buildLocalContext, equipmentId, USER_ID } from '../builders/local-context';
import { openUserDbFile } from '../support/local-db';

const BENCH = exerciseBySlug('barbell-bench-press');
const PUSH_UP = exerciseBySlug('push-up');
const PLANK = exerciseBySlug('plank');
const SQUAT = exerciseBySlug('bodyweight-squat');

/** Um dia na "Academia" (barra e banco) com supino (3 × 8–12, 40 kg) e flexão (3 × 8–12). */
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
  return { ...local, environments, plans, sessions, gym, day, bench, pushUp };
}

const values = (
  reps: number | null,
  loadKg: number | null = null,
  durationS: number | null = null,
) => ({
  reps,
  durationS,
  loadKg,
});

describe('iniciar a sessão (decisão 110)', () => {
  it('EXE-10: a sessão copia nome, prescrição e ambiente com os equipamentos', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    expect(session).toMatchObject({
      workoutId: s.day.id,
      workoutNameSnapshot: 'Treino A',
      status: 'in_progress',
      environmentId: s.gym.id,
      finishedAt: null,
    });
    expect(session.environmentSnapshot).toEqual({
      name: 'Academia',
      equipment: expect.arrayContaining([
        expect.objectContaining({ equipment_id: equipmentId('barbell'), quantity: 1 }),
        expect.objectContaining({ equipment_id: equipmentId('flat-bench') }),
      ]),
    });
    expect(session.exercises.map((e) => [e.exerciseId, e.position, e.workoutExerciseId])).toEqual([
      [BENCH.id, 0, s.bench.id],
      [PUSH_UP.id, 1, s.pushUp.id],
    ]);
    expect(session.exercises[0]).toMatchObject({
      exerciseNameSnapshot: BENCH.name,
      prescription: {
        sets: 3,
        repsMin: 8,
        repsMax: 12,
        targetLoadKg: 40,
        loadMode: 'total',
        restSeconds: 90,
        tracksLoad: true,
        tracksTime: false,
        origin: 'plan',
      },
    });
  });

  it('EXE-03: editar ou remover no treino e excluir o ambiente não mudam a sessão', () => {
    const s = setup();
    const before = s.sessions.start({ workoutId: s.day.id });
    s.plans.updateExercise(s.bench.id, {
      prescription: buildPrescription({ sets: 5, loadKg: 60, loadMode: 'total' }),
    });
    s.plans.removeExercise(s.pushUp.id);
    s.environments.remove(s.gym.id);
    const after = s.sessions.get(before.id)!;
    expect(after.workoutNameSnapshot).toBe('Treino A');
    expect(after.environmentSnapshot).toEqual(before.environmentSnapshot);
    expect(after.exercises.map((e) => [e.exerciseNameSnapshot, e.prescription])).toEqual(
      before.exercises.map((e) => [e.exerciseNameSnapshot, e.prescription]),
    );
  });

  it('EXE-05: com uma sessão em andamento, outra não começa; depois de concluir, sim', () => {
    const s = setup();
    const first = s.sessions.start({ workoutId: s.day.id });
    const queued = pendingItems(s.db, 1000).length;
    expect(() => s.sessions.start({ workoutId: s.day.id })).toThrow(
      expect.objectContaining({ code: 'in_progress' }),
    );
    expect(pendingItems(s.db, 1000)).toHaveLength(queued);
    s.sessions.finish(first.id);
    expect(s.sessions.start({ workoutId: s.day.id }).id).not.toBe(first.id);
    expect(s.sessions.inProgress()).toHaveLength(1);
  });

  it('EXE-06: em outro lugar, o que fica e o que troca entram adaptados; o que sai não; o plano não muda', () => {
    const s = setup();
    const home = s.environments.create({ name: 'Casa', type: 'home' });
    const plan = s.plans.active();
    const changes: DayChange[] = [
      {
        kind: 'replaced',
        fromExerciseId: BENCH.id,
        exerciseId: PUSH_UP.id,
        prescription: buildPrescription({ sets: 4 }),
        tier: 'same_pattern_and_muscle',
        loadHint: null,
      },
      { kind: 'removed', fromExerciseId: PUSH_UP.id, reason: 'equipment' },
    ];
    const session = s.sessions.start({ workoutId: s.day.id, environmentId: home.id, changes });
    expect(session.environmentId).toBe(home.id);
    expect(session.environmentSnapshot).toEqual({ name: 'Casa', equipment: [] });
    expect(session.exercises).toHaveLength(1);
    expect(session.exercises[0]).toMatchObject({
      exerciseId: PUSH_UP.id,
      workoutExerciseId: s.bench.id,
      prescription: { sets: 4, origin: 'adapted', tracksLoad: false },
    });
    expect(s.plans.active()).toEqual(plan);
  });

  it('EXE-06: adaptação que não bate com o dia não começa nada', () => {
    const s = setup();
    const queued = pendingItems(s.db, 1000).length;
    expect(() =>
      s.sessions.start({
        workoutId: s.day.id,
        changes: [{ kind: 'removed', fromExerciseId: BENCH.id, reason: 'equipment' }],
      }),
    ).toThrow(SessionError);
    expect(s.sessions.inProgress()).toEqual([]);
    expect(pendingItems(s.db, 1000)).toHaveLength(queued);
  });
});

describe('séries', () => {
  it('EXE-02: cada série é gravada ao concluir, numa gravação, com o item na fila', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const before = s.writes.count;
    const set = s.sessions.recordSet(session.exercises[0]!.id, 1, values(10, 40));
    expect(s.writes.count).toBe(before + 1);
    expect(set).toMatchObject({ setNumber: 1, reps: 10, loadKg: 40, isWarmup: false });
    expect(set.completedAt).not.toBeNull();
    expect(pendingItems(s.db, 1000).at(-1)).toMatchObject({
      tableName: 'session_sets',
      operation: 'upsert',
    });
  });

  it('EXE-02: fechar e abrir o app não perde as séries nem a sessão em andamento', () => {
    const dir = mkdtempSync(join(tmpdir(), 'forja-session-'));
    try {
      const first = openUserDbFile(dir, USER_ID);
      applyEmbeddedCatalog(first.db);
      const s = setup({ db: first.db });
      const session = s.sessions.start({ workoutId: s.day.id });
      s.sessions.recordSet(session.exercises[0]!.id, 1, values(12, 40));
      first.sqlite.close();

      const reopened = openUserDbFile(dir, USER_ID);
      const sessions = createSessionsRepository({ ...s.ctx, db: reopened.db });
      expect(sessions.inProgress().map((x) => x.id)).toEqual([session.id]);
      expect(sessions.get(session.id)!.exercises[0]!.sets.map((x) => x.reps)).toEqual([12]);
      reopened.sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('EXE-13: o mesmo número de série duas vezes (toque duplo) grava uma só', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const id = session.exercises[0]!.id;
    const first = s.sessions.recordSet(id, 1, values(10, 40));
    const queued = pendingItems(s.db, 1000).length;
    expect(s.sessions.recordSet(id, 1, values(10, 40))).toEqual(first);
    expect(pendingItems(s.db, 1000)).toHaveLength(queued);
    expect(s.sessions.get(session.id)!.exercises[0]!.sets).toHaveLength(1);
  });

  it('CTL-11: valor de controle desligado é recusado e nada é gravado', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const pushUp = session.exercises[1]!.id;
    const queued = pendingItems(s.db, 1000).length;
    expect(() => s.sessions.recordSet(pushUp, 1, values(10, 20))).toThrow(
      expect.objectContaining({ code: 'invalid' }),
    );
    expect(() => s.sessions.recordSet(pushUp, 0, values(10))).toThrow(SessionError);
    expect(() => s.sessions.recordSet(pushUp, 51, values(10))).toThrow(SessionError);
    expect(pendingItems(s.db, 1000)).toHaveLength(queued);
  });

  it('EXE-14: séries já feitas podem ser corrigidas, com a mesma conferência', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const set = s.sessions.recordSet(session.exercises[0]!.id, 1, values(10, 40));
    expect(s.sessions.editSet(set.id, values(9, 42.5))).toMatchObject({
      id: set.id,
      reps: 9,
      loadKg: 42.5,
    });
    expect(() => s.sessions.editSet(set.id, values(9, 42.5, 30))).toThrow(SessionError);
    expect(s.sessions.get(session.id)!.exercises[0]!.sets[0]).toMatchObject({
      reps: 9,
      loadKg: 42.5,
    });
  });

  it('EXE-22: série de aquecimento fica marcada (decisão 117)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const set = s.sessions.recordSet(session.exercises[0]!.id, 1, values(12, 20), { warmup: true });
    expect(set.isWarmup).toBe(true);
  });
});

describe('mudanças durante a sessão', () => {
  it('EXE-08: mudar a prescrição vale só para a sessão; ligar ou desligar controle é recusado', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const bench = session.exercises[0]!;
    const plan = s.plans.active();
    const changed: WorkoutControls = { ...bench.prescription, sets: 4, targetLoadKg: 45 };
    s.sessions.updatePrescription(bench.id, changed);
    expect(s.sessions.get(session.id)!.exercises[0]!.prescription).toMatchObject({
      sets: 4,
      targetLoadKg: 45,
      origin: 'plan',
    });
    expect(s.plans.active()).toEqual(plan);
    expect(() =>
      s.sessions.updatePrescription(bench.id, {
        ...bench.prescription,
        tracksLoad: false,
        loadMode: null,
        targetLoadKg: null,
      }),
    ).toThrow(SessionError);
  });

  it('EXE-14: trocar só sem série feita; adicionar entra no fim, sem ligação com o plano', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const [bench, pushUp] = session.exercises;
    s.sessions.recordSet(bench!.id, 1, values(10, 40));
    const squat = { exerciseId: SQUAT.id, prescription: pushUp!.prescription, isUnilateral: false };
    expect(() => s.sessions.swapExercise(bench!.id, squat)).toThrow(SessionError);
    s.sessions.swapExercise(pushUp!.id, squat);
    const plank = {
      exerciseId: PLANK.id,
      prescription: {
        ...pushUp!.prescription,
        tracksTime: true,
        durationMinS: 20,
        durationMaxS: 30,
      },
      isUnilateral: false,
    };
    const added = s.sessions.addExercise(session.id, plank);
    const after = s.sessions.get(session.id)!;
    expect(
      after.exercises.map((e) => [e.exerciseId, e.prescription.origin, e.workoutExerciseId]),
    ).toEqual([
      [BENCH.id, 'plan', s.bench.id],
      [SQUAT.id, 'swapped', s.pushUp.id],
      [PLANK.id, 'added', null],
    ]);
    expect(after.exercises[1]!.exerciseNameSnapshot).toBe(SQUAT.name);
    expect(added.position).toBe(2);
  });

  it('EXE-21: esforço e dor são gravados e podem mudar; repetir não vai à fila (decisão 116)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const id = session.exercises[0]!.id;
    s.sessions.setEffort(id, 'hard', true);
    expect(s.sessions.get(session.id)!.exercises[0]).toMatchObject({
      effort: 'hard',
      hadPain: true,
    });
    const queued = pendingItems(s.db, 1000).length;
    s.sessions.setEffort(id, 'hard', true);
    expect(pendingItems(s.db, 1000)).toHaveLength(queued);
    s.sessions.setEffort(id, null, false);
    expect(s.sessions.get(session.id)!.exercises[0]).toMatchObject({
      effort: null,
      hadPain: false,
    });
  });
});

describe('fim da sessão', () => {
  it('SIN-09: concluída não volta a mudar; nada mais é gravado nela', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const id = session.exercises[0]!.id;
    s.sessions.finish(session.id);
    expect(s.sessions.get(session.id)).toMatchObject({ status: 'completed' });
    expect(s.sessions.get(session.id)!.finishedAt).not.toBeNull();
    expect(() => s.sessions.recordSet(id, 1, values(10, 40))).toThrow(
      expect.objectContaining({ code: 'finished' }),
    );
    expect(() => s.sessions.finish(session.id)).toThrow(SessionError);
    expect(() => s.sessions.abandon(session.id)).toThrow(SessionError);
    expect(() => s.sessions.setEffort(id, 'easy', false)).toThrow(SessionError);
  });

  it('EXE-23: descartar deixa a sessão abandonada, com as séries (decisão 111)', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    s.sessions.recordSet(session.exercises[0]!.id, 1, values(10, 40));
    s.sessions.abandon(session.id);
    const after = s.sessions.get(session.id)!;
    expect(after.status).toBe('abandoned');
    expect(after.exercises[0]!.sets).toHaveLength(1);
    expect(s.sessions.inProgress()).toEqual([]);
  });

  it('EXE-20: o último treino concluído ignora sessões descartadas ou em andamento', () => {
    const s = setup();
    const other = s.plans.active()!.workouts[1]!;
    expect(s.sessions.lastCompletedWorkoutId()).toBeNull();
    s.sessions.finish(s.sessions.start({ workoutId: s.day.id }).id);
    s.sessions.abandon(s.sessions.start({ workoutId: other.id }).id);
    s.sessions.start({ workoutId: other.id });
    expect(s.sessions.lastCompletedWorkoutId()).toBe(s.day.id);
  });

  it('EXE-11: a série anterior vem da última sessão concluída, sem aquecimento', () => {
    const s = setup();
    const first = s.sessions.start({ workoutId: s.day.id });
    const bench = first.exercises[0]!.id;
    s.sessions.recordSet(bench, 1, values(12, 20), { warmup: true });
    s.sessions.recordSet(bench, 2, values(10, 40));
    s.sessions.recordSet(bench, 3, values(9, 40));
    s.sessions.finish(first.id);
    const open = s.sessions.start({ workoutId: s.day.id });
    s.sessions.recordSet(open.exercises[0]!.id, 1, values(5, 50));
    expect(s.sessions.previousSet(BENCH.id)).toEqual({
      controls: expect.objectContaining({ tracksReps: true, tracksLoad: true }),
      values: values(9, 40),
    });
    expect(s.sessions.previousSet(PLANK.id)).toBeNull();
  });

  it('EXE-11: sessão mais recente só com aquecimento não conta; vem a série normal anterior', () => {
    const s = setup();
    const first = s.sessions.start({ workoutId: s.day.id });
    s.sessions.recordSet(first.exercises[0]!.id, 1, values(10, 40));
    s.sessions.finish(first.id);
    const second = s.sessions.start({ workoutId: s.day.id });
    s.sessions.recordSet(second.exercises[0]!.id, 1, values(12, 20), { warmup: true });
    s.sessions.finish(second.id);
    expect(s.sessions.previousSet(BENCH.id)?.values).toEqual(values(10, 40));
  });
});

describe('isolamento', () => {
  it('SEG-01 (aparelho): outra conta não vê nem mexe nas sessões', () => {
    const s = setup();
    const session = s.sessions.start({ workoutId: s.day.id });
    const other = createSessionsRepository({
      ...s.ctx,
      userId: '0b0b0b0b-0000-4000-8000-00000000000b',
    });
    expect(other.inProgress()).toEqual([]);
    expect(other.get(session.id)).toBeNull();
    expect(() => other.recordSet(session.exercises[0]!.id, 1, values(10, 40))).toThrow(
      SessionError,
    );
    expect(() => other.finish(session.id)).toThrow(SessionError);
    expect(() => other.start({ workoutId: s.day.id })).toThrow(SessionError);
  });
});
