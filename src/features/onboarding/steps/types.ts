import type { OnboardingAnswers } from '@/domain/onboarding/steps';

export type StepProps = {
  answers: OnboardingAnswers;
  /** Guarda a resposta no rascunho sem sair do passo. */
  update(patch: Partial<OnboardingAnswers>): void;
  /** Guarda (se houver) e vai para o passo seguinte. */
  next(patch?: Partial<OnboardingAnswers>): void;
  /** Sem `back`, é o primeiro passo. */
  back?: () => void;
};
