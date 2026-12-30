import { z } from 'zod';

/** Iguais às constraints de `training_preferences` e `profiles` no Postgres (USR-11). */
export const PREFERENCE_LIMITS = {
  daysPerWeek: { min: 1, max: 6 },
  sessionMinutes: { min: 20, max: 120 },
  priorityMuscles: 11,
} as const;

export const GOALS = [
  'strength',
  'hypertrophy',
  'endurance',
  'weight_loss',
  'general_health',
] as const;
export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const TRAINING_STYLES = ['balanced', 'weights', 'calisthenics'] as const;
export const BODY_AREAS = [
  'shoulder',
  'elbow',
  'wrist',
  'neck',
  'lower_back',
  'hip',
  'knee',
  'ankle',
] as const;

const { daysPerWeek, sessionMinutes, priorityMuscles } = PREFERENCE_LIMITS;

export const trainingPreferencesSchema = z.object({
  goal: z.enum(GOALS),
  level: z.enum(LEVELS),
  daysPerWeek: z.number().int().min(daysPerWeek.min).max(daysPerWeek.max),
  sessionMinutes: z.number().int().min(sessionMinutes.min).max(sessionMinutes.max),
  trainingStyle: z.enum(TRAINING_STYLES),
  priorityMuscleIds: z.array(z.string()).max(priorityMuscles),
  limitations: z.array(z.enum(BODY_AREAS)),
});

export type TrainingPreferences = z.infer<typeof trainingPreferencesSchema>;
