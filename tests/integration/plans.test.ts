import { eq } from 'drizzle-orm';

import { exercises, workoutPlans } from '../../src/data/local/schema';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createPlansRepository, PlanError } from '../../src/data/repositories/plans';
import { pendingItems } from '../../src/data/sync/outbox';
import { rowId } from '../../src/data/sync/tables';
import type { DayChange } from '../../src/domain/workout/environment-change';
import { buildPrescription, exerciseBySlug, templateEnvironment } from '../builders/domain';
import { generatePlan } from '../builders/generator';
import { buildLocalContext } from '../builders/local-context';

function setup() {
  const local = buildLocalContext();
  const env = createEnvironmentsRepository(local.ctx).create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
  });
  const generated = (seed = 'forja') =>
    generatePlan(
      { dayEnvironments: [{ id: env.id, environment: templateEnvironment('partial-gym') }] },
      seed,
    );
  return { ...local, env, repo: createPlansRepository(local.ctx), generated };
}

/** Plano manual com um dia e os exercícios dados, para testar a edição. */
function withDay(slugs: string[]) {
  const s = setup();
  const plan = s.repo.createManual({ days: 1, environmentId: s.env.id });
  const day = plan.workouts[0]!;
  const rows = slugs.map((slug) =>
    s.repo.addExercise(day.id, exerciseBySlug(slug).id, buildPrescription()),
  );
  const order = () => s.repo.active()!.workouts[0]!.exercises.map((e) => e.id);
  const positions = () => s.repo.active()!.workouts[0]!.exercises.map((e) => e.position);
  return { ...s, day, rows, order, positions };
}

describe('plano e treinos no aparelho', () => {
  it('GER-26: o plano aceito guarda semente, versão e entrada, com os dias e exercícios do gerador', () => {
    const { repo, generated } = setup();
    const plan = generated();
    const saved = repo.saveGenerated(plan);
    expect(saved.plan).toMatchObject({
      status: 'active',
      source: 'generated',
      seed: 'forja',
      generatorVersion: plan.generatorVersion,
    });
    expect(saved.plan.generationInput).toEqual(plan.generationInput);
    expect(saved.workouts.map((w) => w.name)).toEqual(plan.days.map((d) => d.name));
    saved.workouts.forEach((w, i) => {
      expect(w.position).toBe(i);
      expect(w.exercises.map((e) => e.exerciseId)).toEqual(
        plan.days[i]!.exercises.map((e) => e.exerciseId),
      );
      expect(w.exercises.map((e) => e.position)).toEqual(w.exercises.map((_, p) => p));
    });
  });

  it('TRN-01: aceitar outro plano arquiva o anterior na mesma transação (decisão 86)', () => {
    const { repo, generated, db } = setup();
    const first = repo.saveGenerated(generated('a'));
    const before = pendingItems(db).length;
    const second = repo.saveGenerated(generated('b'));
    expect(repo.active()!.plan.id).toBe(second.plan.id);
    const rows = db.select().from(workoutPlans).all();
    expect(rows.filter((p) => p.status === 'active')).toHaveLength(1);
    expect(rows.find((p) => p.id === first.plan.id)?.status).toBe('archived');
    const queued = pendingItems(db).slice(before);
    expect(queued[0]).toMatchObject({
      tableName: 'workout_plans',
      payload: { id: first.plan.id, status: 'archived' },
    });
    expect(queued[1]).toMatchObject({
      tableName: 'workout_plans',
      payload: { id: second.plan.id },
    });
  });

  it('SIN-01: um exercício inválido no plano gerado não deixa nada gravado, nem na fila', () => {
    const { repo, generated, db } = setup();
    const plan = generated();
    plan.days[1]!.exercises[0]!.prescription = buildPrescription({ sets: 0 });
    const before = pendingItems(db).length;
    expect(() => repo.saveGenerated(plan)).toThrow(PlanError);
    expect(repo.active()).toBeNull();
    expect(pendingItems(db)).toHaveLength(before);
  });

  it('TRN-02: o plano manual tem os dias da preferência, vazios e no ambiente dado (decisão 90)', () => {
    const { repo, env } = setup();
    const plan = repo.createManual({ days: 3, environmentId: env.id });
    expect(plan.plan).toMatchObject({ source: 'manual', seed: null, generationInput: null });
    expect(plan.workouts.map((w) => [w.name, w.environmentId, w.exercises.length])).toEqual([
      ['Treino A', env.id, 0],
      ['Treino B', env.id, 0],
      ['Treino C', env.id, 0],
    ]);
  });

  it('TRN-08: o tempo estimado do dia acompanha cada exercício que entra ou sai', () => {
    const { repo, day, rows } = withDay(['push-up']);
    const minutes = () => repo.active()!.workouts[0]!.estimatedMinutes;
    const one = minutes();
    expect(one).toBeGreaterThan(0);
    repo.addExercise(day.id, exerciseBySlug('bodyweight-squat').id, buildPrescription());
    expect(minutes()).toBeGreaterThan(one!);
    repo.removeExercise(rows[0]!.id);
    expect(minutes()).toBe(one);
  });

  it('CTL-07: ligar e desligar controles no treino não altera o catálogo', () => {
    const { repo, rows, db } = withDay(['push-up']);
    const catalogRow = () =>
      db
        .select()
        .from(exercises)
        .where(eq(exercises.id, exerciseBySlug('push-up').id))
        .get();
    const before = catalogRow();
    repo.updateExercise(rows[0]!.id, {
      prescription: buildPrescription({
        reps: { min: 3, max: 5 },
        seconds: { min: 10, max: 20 },
        loadKg: 10,
        loadMode: 'added',
      }),
    });
    const after = repo.active()!.workouts[0]!.exercises[0]!;
    expect(after).toMatchObject({ tracksReps: true, tracksTime: true, tracksLoad: true });
    expect(catalogRow()).toEqual(before);
  });

  it('CTL-02: controle desligado vai como null, nunca 0', () => {
    const { repo, rows } = withDay(['push-up']);
    const row = repo.updateExercise(rows[0]!.id, {
      prescription: buildPrescription({
        reps: null,
        seconds: { min: 30, max: 45 },
        loadMode: null,
      }),
    });
    expect(row).toMatchObject({
      tracksReps: false,
      repsMin: null,
      repsMax: null,
      tracksLoad: false,
      loadMode: null,
      targetLoadKg: null,
      durationMinS: 30,
    });
  });

  it.each([
    ['séries 0', { sets: 0 }],
    ['séries 11', { sets: 11 }],
    ['faixa invertida', { reps: { min: 12, max: 8 } }],
    ['sem repetições nem tempo', { reps: null, seconds: null }],
    ['carga acima de 1000', { loadKg: 1000.5, loadMode: 'total' as const }],
    ['descanso acima de 30 min', { restSeconds: 1801 }],
  ])('TRN-07: %s é recusado antes de gravar, sem ir para a fila', (_, override) => {
    const { repo, rows, db } = withDay(['push-up']);
    const before = pendingItems(db).length;
    expect(() =>
      repo.updateExercise(rows[0]!.id, { prescription: buildPrescription(override) }),
    ).toThrow(PlanError);
    expect(pendingItems(db)).toHaveLength(before);
  });

  it('TRN-07: notas acima de 1.000 caracteres são recusadas; vazias viram null', () => {
    const { repo, rows } = withDay(['push-up']);
    expect(() => repo.updateExercise(rows[0]!.id, { notes: 'a'.repeat(1001) })).toThrow();
    expect(repo.updateExercise(rows[0]!.id, { notes: '   ' }).notes).toBeNull();
    expect(repo.updateExercise(rows[0]!.id, { notes: ' Pegada fechada ' }).notes).toBe(
      'Pegada fechada',
    );
  });

  it('TRN-03: remover e desfazer recria na mesma posição, com os mesmos valores e outro id (decisão 87)', () => {
    const { repo, rows, order, positions, db } = withDay(['push-up', 'bodyweight-squat', 'plank']);
    repo.updateExercise(rows[1]!.id, { notes: 'Devagar' });
    const removed = repo.removeExercise(rows[1]!.id);
    expect(order()).toEqual([rows[0]!.id, rows[2]!.id]);
    expect(positions()).toEqual([0, 1]);
    expect(
      pendingItems(db).some((i) => i.operation === 'delete' && i.payload.id === rows[1]!.id),
    ).toBe(true);

    const restored = repo.restoreExercise(removed);
    expect(restored.id).not.toBe(rows[1]!.id);
    expect(order()).toEqual([rows[0]!.id, restored.id, rows[2]!.id]);
    expect(positions()).toEqual([0, 1, 2]);
    const { id: _a, createdAt: _b, updatedAt: _c, ...values } = removed;
    const { id: _d, createdAt: _e, updatedAt: _f, ...again } = restored;
    expect(again).toEqual(values);
  });

  it('TRN-04: subir e descer trocam vizinhos; no começo ou no fim nada muda (decisão 88)', () => {
    const { repo, rows, order, positions, db } = withDay(['push-up', 'bodyweight-squat', 'plank']);
    const [a, b, c] = rows.map((r) => r.id);
    repo.moveExercise(c!, 'up');
    expect(order()).toEqual([a, c, b]);
    expect(positions()).toEqual([0, 1, 2]);
    const before = pendingItems(db).length;
    repo.moveExercise(a!, 'up');
    repo.moveExercise(b!, 'down');
    expect(order()).toEqual([a, c, b]);
    expect(pendingItems(db)).toHaveLength(before);
  });

  it('TRN-05: duplicar põe a cópia logo abaixo, destravada (decisão 89)', () => {
    const { repo, rows, order } = withDay(['push-up', 'plank']);
    repo.setLocked(rows[0]!.id, true);
    const copy = repo.duplicateExercise(rows[0]!.id);
    expect(order()).toEqual([rows[0]!.id, copy.id, rows[1]!.id]);
    expect(copy).toMatchObject({ exerciseId: rows[0]!.exerciseId, isLocked: false });
  });

  it('GER-15: travar e destravar; trocar o exercício tira a trava', () => {
    const { repo, rows } = withDay(['push-up']);
    repo.setLocked(rows[0]!.id, true);
    expect(repo.active()!.workouts[0]!.exercises[0]!.isLocked).toBe(true);
    const swapped = repo.replaceExercise(
      rows[0]!.id,
      exerciseBySlug('incline-push-up').id,
      buildPrescription(),
    );
    expect(swapped).toMatchObject({ isLocked: false, position: 0 });
  });

  it('AMB-09: o dia guarda o ambiente e aceita ficar sem ambiente', () => {
    const { repo, day } = withDay([]);
    repo.setWorkoutEnvironment(day.id, null);
    expect(repo.active()!.workouts[0]!.environmentId).toBeNull();
  });

  it('SEG-01 (aparelho): outro usuário não vê nem altera o plano', () => {
    const { repo, rows, ctx } = withDay(['push-up']);
    const other = createPlansRepository({ ...ctx, userId: '0b0b0b0b-0000-4000-8000-00000000000b' });
    expect(other.active()).toBeNull();
    expect(() => other.removeExercise(rows[0]!.id)).toThrow(PlanError);
    expect(repo.active()!.workouts[0]!.exercises).toHaveLength(1);
  });
});

describe('trocar o ambiente de um dia (decisão 95)', () => {
  const kept = (slug: string, loadKg: number | null = null): DayChange => ({
    kind: 'kept',
    fromExerciseId: exerciseBySlug(slug).id,
    exerciseId: exerciseBySlug(slug).id,
    prescription: buildPrescription({ loadKg, loadMode: loadKg === null ? null : 'total' }),
    tier: null,
    loadHint: null,
  });

  it('AMB-19: ambiente, trocas e saídas entram juntos, numa gravação; posições e tempo se acertam', () => {
    // O que sai fica no meio: as posições dos seguintes precisam subir.
    const s = withDay(['push-up', 'lat-pulldown', 'barbell-back-squat']);
    s.repo.setLocked(s.rows[2]!.id, true);
    const home = createEnvironmentsRepository(s.ctx).create({ name: 'Casa', type: 'home' });
    const minutesBefore = s.repo.active()!.workouts[0]!.estimatedMinutes!;
    const before = s.writes.count;
    const queued = pendingItems(s.db, 1000).length;
    s.repo.changeWorkoutEnvironment(s.day.id, home.id, [
      kept('push-up'),
      { kind: 'removed', fromExerciseId: exerciseBySlug('lat-pulldown').id, reason: 'equipment' },
      {
        kind: 'replaced',
        fromExerciseId: exerciseBySlug('barbell-back-squat').id,
        exerciseId: exerciseBySlug('bodyweight-squat').id,
        prescription: buildPrescription({ sets: 4, reps: { min: 12, max: 15 }, loadKg: null }),
        tier: 'same_family',
        loadHint: null,
      },
    ]);
    expect(s.writes.count).toBe(before + 1);
    const day = s.repo.active()!.workouts[0]!;
    expect(day.environmentId).toBe(home.id);
    expect(day.exercises.map((e) => [e.exerciseId, e.position])).toEqual([
      [exerciseBySlug('push-up').id, 0],
      [exerciseBySlug('bodyweight-squat').id, 1],
    ]);
    expect(day.exercises[1]).toMatchObject({ sets: 4, repsMin: 12, repsMax: 15, isLocked: false });
    expect(day.exercises[0]!.id).toBe(s.rows[0]!.id);
    expect(day.estimatedMinutes).toBeLessThan(minutesBefore);
    const sent = pendingItems(s.db, 1000).slice(queued);
    expect(sent.map((i) => [i.tableName, i.operation])).toEqual(
      expect.arrayContaining([
        ['workouts', 'upsert'],
        ['workout_exercises', 'upsert'],
        ['workout_exercises', 'delete'],
      ]),
    );
    // O que fica igual não vai de novo para a fila.
    expect(sent.some((i) => i.rowId === rowId('workout_exercises', s.rows[0]!))).toBe(false);
    expect(sent.some((i) => i.rowId === rowId('workout_exercises', s.rows[2]!))).toBe(true);
  });

  it('AMB-19: o que fica recebe a carga ajustada ao lugar', () => {
    const s = withDay(['goblet-squat']);
    const home = createEnvironmentsRepository(s.ctx).create({ name: 'Casa', type: 'home' });
    s.repo.changeWorkoutEnvironment(s.day.id, home.id, [kept('goblet-squat', 12)]);
    expect(s.repo.active()!.workouts[0]!.exercises[0]!.targetLoadKg).toBe(12);
  });

  it('AMB-19: lista que não bate com o dia (mudou enquanto a tela estava aberta) não grava nada', () => {
    const s = withDay(['push-up', 'plank']);
    const home = createEnvironmentsRepository(s.ctx).create({ name: 'Casa', type: 'home' });
    const queued = pendingItems(s.db).length;
    expect(() => s.repo.changeWorkoutEnvironment(s.day.id, home.id, [kept('push-up')])).toThrow(
      PlanError,
    );
    expect(() =>
      s.repo.changeWorkoutEnvironment(s.day.id, home.id, [kept('plank'), kept('push-up')]),
    ).toThrow(PlanError);
    expect(s.repo.active()!.workouts[0]!.environmentId).toBe(s.env.id);
    expect(pendingItems(s.db)).toHaveLength(queued);
  });
});
