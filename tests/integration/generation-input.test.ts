import { sessionExercises, sessionSets, workoutSessions } from '../../src/data/local/schema';
import { createBodyMeasurementsRepository } from '../../src/data/repositories/body-measurements';
import { createCatalogRepository } from '../../src/data/repositories/catalog';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createExercisePreferencesRepository } from '../../src/data/repositories/exercise-preferences';
import { buildGenerationInput } from '../../src/data/repositories/generation-input';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createLimitationsRepository } from '../../src/data/repositories/limitations';
import { createPlansRepository } from '../../src/data/repositories/plans';
import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import { generateWorkoutPlan } from '../../src/domain/generator/generate';
import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../../src/domain/profile/screening';
import { buildPrescription, exerciseBySlug, muscleId } from '../builders/domain';
import { buildLocalContext, equipmentId, USER_ID } from '../builders/local-context';

const TODAY = '2027-03-10';
const answers = (yes = false) =>
  Object.fromEntries(SCREENING_QUESTIONS.map((q) => [q.key, yes])) as ScreeningAnswers;

/** Ana, 36 anos, com perfil, preferências, peso, triagem, limitação e a academia como padrão. */
function seeded() {
  const local = buildLocalContext();
  const { ctx } = local;
  createProfileRepository(ctx).save({
    name: 'Ana',
    birthDate: '1990-05-20',
    heightCm: 165,
    experienceLevel: 'intermediate',
  });
  createPreferencesRepository(ctx).save({
    goal: 'strength',
    daysPerWeek: 3,
    sessionMinutes: 45,
    trainingStyle: 'weights',
    priorityMuscleIds: [muscleId('glutes')],
  });
  createBodyMeasurementsRepository(ctx).add({
    weightKg: 64,
    measuredAt: '2027-01-10T08:00:00.000Z',
  });
  createBodyMeasurementsRepository(ctx).add({
    weightKg: 62.5,
    measuredAt: '2027-03-01T08:00:00.000Z',
  });
  createLimitationsRepository(ctx).replace([{ bodyArea: 'knee' }]);
  createHealthScreeningsRepository(ctx).record({
    answers: answers(),
    consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-01T10:00:00.000Z' },
  });
  const environments = createEnvironmentsRepository(ctx);
  const gym = environments.create({
    name: 'Academia',
    type: 'gym',
    isDefault: true,
    equipment: [
      { equipmentId: equipmentId('dumbbells'), quantity: 2, availableLoadsKg: [4, 6, 8] },
    ],
  });
  const home = environments.create({
    name: 'Casa',
    type: 'home',
    space: 'small',
    allowsImpact: false,
    equipment: [{ equipmentId: equipmentId('mat') }],
  });
  return { ...local, gym, home, build: () => buildGenerationInput(ctx, TODAY) };
}

/** Uma sessão concluída com uma série de carga, gravada direto no banco (a execução é da Fase 7). */
function completedSession(
  local: ReturnType<typeof seeded>,
  input: {
    exerciseId: string;
    environmentId: string;
    loadKg: number;
    at: string;
    warmup?: boolean;
  },
) {
  const { db, ctx } = local;
  const sessionId = ctx.newId();
  const sessionExerciseId = ctx.newId();
  const stamp = { createdAt: input.at, updatedAt: input.at };
  db.insert(workoutSessions)
    .values({
      id: sessionId,
      userId: USER_ID,
      environmentId: input.environmentId,
      workoutNameSnapshot: 'Treino A',
      status: 'completed',
      startedAt: input.at,
      finishedAt: input.at,
      ...stamp,
    })
    .run();
  db.insert(sessionExercises)
    .values({
      id: sessionExerciseId,
      userId: USER_ID,
      sessionId,
      exerciseId: input.exerciseId,
      exerciseNameSnapshot: 'Exercício',
      position: 0,
      prescriptionSnapshot: {},
      ...stamp,
    })
    .run();
  db.insert(sessionSets)
    .values({
      id: ctx.newId(),
      userId: USER_ID,
      sessionExerciseId,
      setNumber: 1,
      isWarmup: input.warmup ?? false,
      reps: 8,
      loadKg: input.loadKg,
      completedAt: input.at,
      ...stamp,
    })
    .run();
}

describe('entrada do gerador montada do aparelho', () => {
  it('TRN-11: junta perfil, preferências, peso atual, triagem e limitações', () => {
    const { build } = seeded();
    const result = build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input).toMatchObject({
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'weights',
      priorityMuscleIds: [muscleId('glutes')],
      limitations: ['knee'],
      age: 36,
      weightKg: 62.5,
      heightCm: 165,
      screening: { needsClearance: false, consentVersion: CONSENT_VERSION },
      favoriteExerciseIds: [],
      blockedExerciseIds: [],
      previousPlanExerciseIds: [],
      recordedLoads: [],
      locked: [],
    });
  });

  it('TRN-11: a idade é a de anos completos no dia da geração', () => {
    const local = seeded();
    expect(buildGenerationInput(local.ctx, '2027-05-19')).toMatchObject({ input: { age: 36 } });
    expect(buildGenerationInput(local.ctx, '2027-05-20')).toMatchObject({ input: { age: 37 } });
  });

  it('TRN-11: sem plano, todos os dias usam o ambiente padrão, com os equipamentos e as cargas', () => {
    const { build, gym } = seeded();
    const result = build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input.dayEnvironments.map((d) => d.id)).toEqual([gym.id, gym.id, gym.id]);
    expect(result.input.dayEnvironments[0]!.environment).toEqual({
      space: 'normal',
      allowsImpact: true,
      equipment: [
        {
          equipmentId: equipmentId('dumbbells'),
          quantity: 2,
          availableLoadsKg: [4, 6, 8],
          loadStepKg: null,
          maxLoadKg: null,
          safetyConfirmed: false,
        },
      ],
    });
  });

  it('TRN-11: com plano, cada dia usa o ambiente dele; dia sem ambiente usa o padrão (decisão 96)', () => {
    const local = seeded();
    const plans = createPlansRepository(local.ctx);
    const plan = plans.createManual({ days: 3, environmentId: local.gym.id });
    plans.setWorkoutEnvironment(plan.workouts[1]!.id, local.home.id);
    plans.setWorkoutEnvironment(plan.workouts[2]!.id, null);
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input.dayEnvironments.map((d) => d.id)).toEqual([
      local.gym.id,
      local.home.id,
      local.gym.id,
    ]);
    expect(result.input.dayEnvironments[1]!.environment).toMatchObject({
      space: 'small',
      allowsImpact: false,
    });
  });

  it('AMB-09: o dia cujo ambiente foi excluído passa a usar o padrão', () => {
    const local = seeded();
    const plans = createPlansRepository(local.ctx);
    const plan = plans.createManual({ days: 3, environmentId: local.gym.id });
    plans.setWorkoutEnvironment(plan.workouts[0]!.id, local.home.id);
    createEnvironmentsRepository(local.ctx).remove(local.home.id);
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input.dayEnvironments[0]!.id).toBe(local.gym.id);
  });

  it('GER-15, GER-24: o plano ativo entrega os exercícios usados e os travados com a prescrição', () => {
    const local = seeded();
    const plans = createPlansRepository(local.ctx);
    const plan = plans.createManual({ days: 3, environmentId: local.gym.id });
    const prescription = buildPrescription({ sets: 4, reps: { min: 6, max: 8 } });
    const locked = plans.addExercise(
      plan.workouts[1]!.id,
      exerciseBySlug('push-up').id,
      prescription,
    );
    plans.addExercise(
      plan.workouts[0]!.id,
      exerciseBySlug('bodyweight-squat').id,
      buildPrescription(),
    );
    plans.setLocked(locked.id, true);
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input.previousPlanExerciseIds).toEqual(
      [exerciseBySlug('push-up').id, exerciseBySlug('bodyweight-squat').id].sort(),
    );
    expect(result.input.locked).toEqual([
      { dayIndex: 1, exerciseId: exerciseBySlug('push-up').id, prescription },
    ]);
  });

  it('TRN-11: favoritos e bloqueados entram na entrada', () => {
    const local = seeded();
    const prefs = createExercisePreferencesRepository(local.ctx);
    prefs.set(exerciseBySlug('push-up').id, 'favorite');
    prefs.set(exerciseBySlug('plank').id, 'blocked');
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input.favoriteExerciseIds).toEqual([exerciseBySlug('push-up').id]);
    expect(result.input.blockedExerciseIds).toEqual([exerciseBySlug('plank').id]);
  });

  it('GER-22: a carga registrada é a última de cada exercício em cada ambiente, sem aquecimento', () => {
    const local = seeded();
    const press = exerciseBySlug('push-up').id;
    completedSession(local, {
      exerciseId: press,
      environmentId: local.gym.id,
      loadKg: 10,
      at: '2027-03-01T10:00:00.000Z',
    });
    completedSession(local, {
      exerciseId: press,
      environmentId: local.gym.id,
      loadKg: 12,
      at: '2027-03-05T10:00:00.000Z',
    });
    completedSession(local, {
      exerciseId: press,
      environmentId: local.gym.id,
      loadKg: 20,
      at: '2027-03-06T10:00:00.000Z',
      warmup: true,
    });
    completedSession(local, {
      exerciseId: press,
      environmentId: local.home.id,
      loadKg: 4,
      at: '2027-03-02T10:00:00.000Z',
    });
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    expect(result.input.recordedLoads).toEqual(
      [
        {
          exerciseId: press,
          environmentId: local.gym.id,
          loadKg: 12,
          recordedAt: '2027-03-05T10:00:00.000Z',
        },
        {
          exerciseId: press,
          environmentId: local.home.id,
          loadKg: 4,
          recordedAt: '2027-03-02T10:00:00.000Z',
        },
      ].sort((a, b) =>
        `${a.exerciseId}${a.environmentId}`.localeCompare(`${b.exerciseId}${b.environmentId}`),
      ),
    );
  });

  it('TRN-11: sem perfil completo ou sem ambiente, diz o que falta', () => {
    const empty = buildLocalContext();
    expect(buildGenerationInput(empty.ctx, TODAY)).toEqual({
      ok: false,
      reason: 'profile_incomplete',
    });
    const local = seeded();
    const environments = createEnvironmentsRepository(local.ctx);
    environments.remove(local.gym.id);
    environments.remove(local.home.id);
    expect(local.build()).toEqual({ ok: false, reason: 'no_environment' });
  });

  it('USR-02: a triagem que pede liberação chega ao gerador, que recusa a geração', () => {
    const local = seeded();
    createHealthScreeningsRepository(local.ctx).record({
      answers: answers(true),
      consent: { version: CONSENT_VERSION, acceptedAt: '2027-03-09T10:00:00.000Z' },
    });
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    const generated = generateWorkoutPlan(
      result.input,
      createCatalogRepository(local.db).domainCatalog(),
      'forja',
    );
    expect(generated).toMatchObject({ ok: false, reason: 'clearance_required' });
  });

  it('GER-01: a entrada montada gera um plano que se grava e volta como plano ativo', () => {
    const local = seeded();
    const result = local.build();
    if (!result.ok) throw new Error(result.reason);
    const catalog = createCatalogRepository(local.db).domainCatalog();
    const generated = generateWorkoutPlan(result.input, catalog, 'forja');
    if (!generated.ok) throw new Error(generated.reason);
    const saved = createPlansRepository(local.ctx).saveGenerated(generated.plan);
    expect(saved.workouts).toHaveLength(3);
    const again = local.build();
    if (!again.ok) throw new Error(again.reason);
    expect(again.input.previousPlanExerciseIds.length).toBeGreaterThan(0);
    expect(generateWorkoutPlan(again.input, catalog, 'forja')).toEqual(
      generateWorkoutPlan(again.input, catalog, 'forja'),
    );
  });
});
