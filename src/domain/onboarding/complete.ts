import { z } from 'zod';

import { BODY_AREAS, GOALS, LEVELS, TRAINING_STYLES } from '../profile/preferences';
import { screeningAnswersSchema } from '../profile/screening';
import { environmentDraftSchema, type OnboardingAnswers } from './steps';

/**
 * Respostas prontas para concluir o questionário: todos os passos respondidos. Com o aceite do
 * consentimento, a triagem precisa estar completa; sem ele (`null`, recusou), a triagem não entra
 * e nada de saúde é gravado (decisão 71).
 */
const completeSchema = z
  .object({
    name: z.string(),
    birthDate: z.string(),
    heightCm: z.number(),
    weightKg: z.number(),
    sex: z.enum(['female', 'male', 'other']).nullable(),
    goal: z.enum(GOALS),
    level: z.enum(LEVELS),
    daysPerWeek: z.number(),
    sessionMinutes: z.number(),
    trainingStyle: z.enum(TRAINING_STYLES),
    priorityMuscleIds: z.array(z.string()),
    limitations: z.array(z.enum(BODY_AREAS)),
    environment: environmentDraftSchema,
    consentAcceptedAt: z.string().nullable(),
    screening: z.unknown().optional(),
  })
  .transform((answers, context) => {
    if (answers.consentAcceptedAt === null) return { ...answers, screening: null };
    const screening = screeningAnswersSchema.safeParse(answers.screening);
    if (!screening.success) {
      context.addIssue({ code: 'custom', message: 'triagem incompleta', path: ['screening'] });
      return z.NEVER;
    }
    return { ...answers, screening: screening.data };
  });

export type CompleteAnswers = z.output<typeof completeSchema>;

/** As respostas completas, ou `null` se falta algum passo. */
export function completeAnswers(answers: OnboardingAnswers): CompleteAnswers | null {
  const result = completeSchema.safeParse(answers);
  return result.success ? result.data : null;
}
