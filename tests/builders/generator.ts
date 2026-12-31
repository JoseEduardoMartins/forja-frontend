import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import { generateWorkoutPlan } from '../../src/domain/generator/generate';
import type { GeneratedPlan, GeneratorInput } from '../../src/domain/generator/types';
import type { Catalog, Environment } from '../../src/domain/types';
import { domainCatalog, templateEnvironment } from './domain';

/** Entrada válida do gerador com padrões neutros; cada teste informa só o que importa. */
export function buildGeneratorInput(overrides: Partial<GeneratorInput> = {}): GeneratorInput {
  return {
    goal: 'hypertrophy',
    level: 'intermediate',
    daysPerWeek: 3,
    sessionMinutes: 60,
    trainingStyle: 'balanced',
    priorityMuscleIds: [],
    limitations: [],
    age: 30,
    weightKg: 70,
    heightCm: 175,
    screening: {
      needsClearance: false,
      clearanceConfirmedAt: null,
      consentVersion: CONSENT_VERSION,
    },
    favoriteExerciseIds: [],
    blockedExerciseIds: [],
    previousPlanExerciseIds: [],
    dayEnvironments: [{ id: 'env-1', environment: templateEnvironment('partial-gym') }],
    recordedLoads: [],
    locked: [],
    ...overrides,
  };
}

export const inEnvironment = (environment: Environment, id = 'env-1') => [{ id, environment }];

/** Gera o plano e falha o teste se a geração for recusada. */
export function generatePlan(
  overrides: Partial<GeneratorInput> = {},
  seed = 'forja',
  catalog: Catalog = domainCatalog,
): GeneratedPlan {
  const result = generateWorkoutPlan(buildGeneratorInput(overrides), catalog, seed);
  if (!result.ok) throw new Error(`geração recusada: ${result.reason}`);
  return result.plan;
}

export const slugOf = (id: string, catalog: Catalog = domainCatalog) =>
  catalog.exercises.find((e) => e.id === id)!.slug;
