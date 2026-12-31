import { healthScreenings, localMeta } from '../../src/data/local/schema';
import { createBodyMeasurementsRepository } from '../../src/data/repositories/body-measurements';
import { createEnvironmentsRepository } from '../../src/data/repositories/environments';
import { createHealthScreeningsRepository } from '../../src/data/repositories/health-screenings';
import { createLimitationsRepository } from '../../src/data/repositories/limitations';
import {
  completeOnboarding,
  OnboardingIncompleteError,
} from '../../src/data/repositories/onboarding';
import { createOnboardingDraftStore } from '../../src/data/repositories/onboarding-draft';
import {
  createPreferencesRepository,
  createProfileRepository,
} from '../../src/data/repositories/profile';
import { pendingItems } from '../../src/data/sync/outbox';
import type { OnboardingAnswers } from '../../src/domain/onboarding/steps';
import {
  generationGate,
  SCREENING_QUESTIONS,
  type ScreeningAnswers,
} from '../../src/domain/profile/screening';
import { buildLocalContext, equipmentId } from '../builders/local-context';

const allNo = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;

const answers = (overrides: Partial<OnboardingAnswers> = {}): OnboardingAnswers => ({
  name: 'Ana',
  birthDate: '1990-05-20',
  heightCm: 165,
  weightKg: 62.5,
  sex: null,
  goal: 'hypertrophy',
  level: 'beginner',
  daysPerWeek: 3,
  sessionMinutes: 45,
  trainingStyle: 'balanced',
  priorityMuscleIds: [],
  limitations: ['knee'],
  environment: {
    name: 'Casa',
    type: 'home',
    equipment: [{ equipmentId: equipmentId('mat') }],
  },
  consentAcceptedAt: '2027-03-10T11:59:00.000Z',
  screening: allNo,
  ...overrides,
});

function setup() {
  const t = buildLocalContext();
  createOnboardingDraftStore(t.db).save({ step: 'screening', answers: answers() });
  return t;
}

describe('concluir o questionário', () => {
  it('ONB-09: grava perfil, preferências, peso, limitações, ambiente padrão e triagem juntos', () => {
    const { ctx, db, writes } = setup();
    completeOnboarding(ctx, answers());

    const profile = createProfileRepository(ctx).get();
    expect(profile).toMatchObject({
      name: 'Ana',
      birthDate: '1990-05-20',
      heightCm: 165,
      experienceLevel: 'beginner',
    });
    expect(profile!.onboardingCompletedAt).not.toBeNull();
    expect(createPreferencesRepository(ctx).get()).toMatchObject({
      goal: 'hypertrophy',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'balanced',
    });
    expect(createBodyMeasurementsRepository(ctx).current()?.weightKg).toBe(62.5);
    expect(createLimitationsRepository(ctx).areas()).toEqual(['knee']);
    const environment = createEnvironmentsRepository(ctx).getDefault();
    expect(environment).toMatchObject({ name: 'Casa', type: 'home', isDefault: true });
    expect(createEnvironmentsRepository(ctx).equipmentOf(environment!.id)).toHaveLength(1);
    expect(createHealthScreeningsRepository(ctx).latest()).toMatchObject({
      needsClearance: false,
      consentVersion: 'saude-v1',
      consentedAt: '2027-03-10T11:59:00.000Z',
    });

    expect(new Set(pendingItems(db).map((i) => i.tableName))).toEqual(
      new Set([
        'profiles',
        'training_preferences',
        'body_measurements',
        'user_limitations',
        'training_environments',
        'environment_equipment',
        'health_screenings',
      ]),
    );
    // O rascunho foi apagado e a sincronização foi avisada uma vez só.
    expect(
      db
        .select()
        .from(localMeta)
        .all()
        .filter((m) => m.key === 'onboarding.draft'),
    ).toEqual([]);
    expect(writes.count).toBe(1);
  });

  it('ONB-09: um "sim" na triagem conclui o questionário e bloqueia a geração (decisão 70)', () => {
    const { ctx } = setup();
    completeOnboarding(ctx, answers({ screening: { ...allNo, chest_pain: true } }));
    expect(createProfileRepository(ctx).get()!.onboardingCompletedAt).not.toBeNull();
    expect(generationGate(createHealthScreeningsRepository(ctx).status())).toEqual({
      allowed: false,
      reason: 'clearance_required',
    });
  });

  it('ONB-10: recusar o consentimento conclui sem gravar nada de saúde (decisão 71)', () => {
    const { ctx, db } = setup();
    completeOnboarding(ctx, answers({ consentAcceptedAt: null, screening: { chest_pain: true } }));
    expect(createProfileRepository(ctx).get()!.onboardingCompletedAt).not.toBeNull();
    expect(db.select().from(healthScreenings).all()).toEqual([]);
    expect(pendingItems(db).map((i) => i.tableName)).not.toContain('health_screenings');
    expect(generationGate(createHealthScreeningsRepository(ctx).status())).toEqual({
      allowed: false,
      reason: 'screening_missing',
    });
  });

  it.each([
    ['sem ambiente', { environment: undefined }],
    ['sem resposta das limitações', { limitations: undefined }],
    ['sem resposta do consentimento', { consentAcceptedAt: undefined }],
    ['com aceite e triagem incompleta', { screening: { chest_pain: false } }],
  ])('ONB-09: %s não conclui e não grava nada', (_, overrides) => {
    const { ctx, db, writes } = setup();
    expect(() => completeOnboarding(ctx, answers(overrides))).toThrow(OnboardingIncompleteError);
    expect(createProfileRepository(ctx).get()).toBeNull();
    expect(pendingItems(db)).toEqual([]);
    expect(writes.count).toBe(0);
  });

  it('SIN-01: se uma parte é recusada no meio, nada fica gravado, nem na fila, e o rascunho fica', () => {
    const { ctx, db, writes } = setup();
    const broken = answers({
      environment: {
        name: 'Casa',
        type: 'home',
        equipment: [{ equipmentId: '00000000-0000-4000-8000-0000000000ff' }],
      },
    });
    expect(() => completeOnboarding(ctx, broken)).toThrow();
    expect(createProfileRepository(ctx).get()).toBeNull();
    expect(createPreferencesRepository(ctx).get()).toBeNull();
    expect(createLimitationsRepository(ctx).list()).toEqual([]);
    expect(pendingItems(db)).toEqual([]);
    expect(createOnboardingDraftStore(db).get().step).toBe('screening');
    expect(writes.count).toBe(0);
  });
});
