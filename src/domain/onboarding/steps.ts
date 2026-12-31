import { z } from 'zod';

import { BODY_AREAS, GOALS, LEVELS, TRAINING_STYLES } from '../profile/preferences';
import { screeningAnswersSchema } from '../profile/screening';

/** A ordem do questionário (decisão 65): uma pergunta por tela. */
export const ONBOARDING_STEPS = [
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
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Passo seguinte; `null` depois do último. */
export function nextStep(step: OnboardingStep): OnboardingStep | null {
  return ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) + 1] ?? null;
}

/** Passo anterior; `null` no primeiro. */
export function previousStep(step: OnboardingStep): OnboardingStep | null {
  const index = ONBOARDING_STEPS.indexOf(step);
  return index > 0 ? ONBOARDING_STEPS[index - 1]! : null;
}

/** Progresso para a barra: passo atual (a partir de 1) e total. */
export function stepProgress(step: OnboardingStep): { current: number; total: number } {
  return { current: ONBOARDING_STEPS.indexOf(step) + 1, total: ONBOARDING_STEPS.length };
}

const screeningAnswers = screeningAnswersSchema.partial();

/**
 * O ambiente montado no passo 9: tipo, nome, espaço, impacto e os equipamentos com os detalhes.
 * O repositório confere os limites ao gravar.
 */
export const environmentDraftSchema = z.object({
  /** O modelo escolhido, para o aviso de revisão voltar junto com o rascunho (decisão 72). */
  templateSlug: z.string().nullable().optional(),
  name: z.string(),
  type: z.enum(['gym', 'home', 'condo', 'outdoor', 'other']),
  space: z.enum(['small', 'normal']).optional(),
  allowsImpact: z.boolean().optional(),
  equipment: z.array(
    z.object({
      equipmentId: z.string(),
      quantity: z.number().optional(),
      availableLoadsKg: z.array(z.number()).nullable().optional(),
      loadStepKg: z.number().nullable().optional(),
      maxLoadKg: z.number().nullable().optional(),
      safetyConfirmedAt: z.string().nullable().optional(),
    }),
  ),
});

export type EnvironmentDraft = z.infer<typeof environmentDraftSchema>;

/**
 * O que já foi respondido. Tudo é opcional: o rascunho guarda o que existe até agora, e cada tela
 * valida o próprio passo antes de avançar.
 */
export const onboardingAnswersSchema = z.object({
  name: z.string().optional(),
  birthDate: z.string().optional(),
  heightCm: z.number().optional(),
  weightKg: z.number().optional(),
  sex: z.enum(['female', 'male', 'other']).nullable().optional(),
  goal: z.enum(GOALS).optional(),
  level: z.enum(LEVELS).optional(),
  daysPerWeek: z.number().int().optional(),
  sessionMinutes: z.number().int().optional(),
  trainingStyle: z.enum(TRAINING_STYLES).optional(),
  priorityMuscleIds: z.array(z.string()).optional(),
  limitations: z.array(z.enum(BODY_AREAS)).optional(),
  environment: environmentDraftSchema.optional(),
  /** Data do aceite, ou `null` se recusou (decisão 71). */
  consentAcceptedAt: z.string().nullable().optional(),
  screening: screeningAnswers.optional(),
});

export type OnboardingAnswers = z.infer<typeof onboardingAnswersSchema>;

export const onboardingDraftSchema = z.object({
  step: z.enum(ONBOARDING_STEPS),
  answers: onboardingAnswersSchema,
});

export type OnboardingDraft = z.infer<typeof onboardingDraftSchema>;

/** O começo do questionário. */
export const EMPTY_DRAFT: OnboardingDraft = { step: 'profile', answers: {} };
