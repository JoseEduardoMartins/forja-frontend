import { trainingPreferencesSchema, type TrainingPreferences } from './preferences';

const valid: TrainingPreferences = {
  goal: 'hypertrophy',
  level: 'beginner',
  daysPerWeek: 3,
  sessionMinutes: 45,
  trainingStyle: 'balanced',
  priorityMuscleIds: [],
  limitations: [],
};
const accepts = (overrides: Record<string, unknown>) =>
  trainingPreferencesSchema.safeParse({ ...valid, ...overrides }).success;

describe('preferências de treino', () => {
  it.each([
    ['1 dia', { daysPerWeek: 1 }, true],
    ['6 dias', { daysPerWeek: 6 }, true],
    ['0 dias', { daysPerWeek: 0 }, false],
    ['7 dias', { daysPerWeek: 7 }, false],
    ['20 min', { sessionMinutes: 20 }, true],
    ['120 min', { sessionMinutes: 120 }, true],
    ['19 min', { sessionMinutes: 19 }, false],
    ['121 min', { sessionMinutes: 121 }, false],
    ['nível desconhecido', { level: 'expert' }, false],
    ['objetivo desconhecido', { goal: 'flexibility' }, false],
    ['estilo calistenia', { trainingStyle: 'calisthenics' }, true],
    ['estilo desconhecido', { trainingStyle: 'crossfit' }, false],
    [
      '11 músculos prioritários',
      { priorityMuscleIds: Array.from({ length: 11 }, (_, i) => `m${i}`) },
      true,
    ],
    [
      '12 músculos prioritários',
      { priorityMuscleIds: Array.from({ length: 12 }, (_, i) => `m${i}`) },
      false,
    ],
    ['limitação no joelho', { limitations: ['knee'] }, true],
    ['limitação desconhecida', { limitations: ['tail'] }, false],
  ])('USR-11: %s', (_title, overrides, expected) => {
    expect(accepts(overrides)).toBe(expected);
  });
});
