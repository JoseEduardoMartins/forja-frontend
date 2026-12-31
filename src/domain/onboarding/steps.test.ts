import {
  EMPTY_DRAFT,
  nextStep,
  onboardingDraftSchema,
  ONBOARDING_STEPS,
  previousStep,
  stepProgress,
} from './steps';

describe('passos do questionário', () => {
  it('ONB-01: a ordem é a da decisão 65, com o consentimento antes da triagem', () => {
    expect(ONBOARDING_STEPS).toEqual([
      'profile',
      'goal',
      'level',
      'days',
      'duration',
      'style',
      'priorities',
      'limitations',
      'environment',
      'consent',
      'screening',
    ]);
    expect(ONBOARDING_STEPS.indexOf('consent')).toBeLessThan(ONBOARDING_STEPS.indexOf('screening'));
  });

  it('ONB-01: avança e volta um passo por vez, sem passar das pontas', () => {
    expect(nextStep('profile')).toBe('goal');
    expect(nextStep('consent')).toBe('screening');
    expect(nextStep('screening')).toBeNull();
    expect(previousStep('goal')).toBe('profile');
    expect(previousStep('profile')).toBeNull();
  });

  it('ONB-01: o progresso mostra o passo atual de 11', () => {
    expect(stepProgress('profile')).toEqual({ current: 1, total: 11 });
    expect(stepProgress('screening')).toEqual({ current: 11, total: 11 });
  });

  it('ONB-02: o rascunho começa no primeiro passo, sem respostas', () => {
    expect(EMPTY_DRAFT).toEqual({ step: 'profile', answers: {} });
    expect(onboardingDraftSchema.safeParse(EMPTY_DRAFT).success).toBe(true);
  });

  it('ONB-02: o rascunho recusa passo desconhecido e resposta de triagem que não existe', () => {
    expect(onboardingDraftSchema.safeParse({ step: 'payment', answers: {} }).success).toBe(false);
    expect(
      onboardingDraftSchema.safeParse({
        step: 'screening',
        answers: { screening: { chest_pain: true, smoker: true } },
      }).success,
    ).toBe(false);
  });
});
