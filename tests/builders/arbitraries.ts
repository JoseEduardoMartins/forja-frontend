import { CONSENT_VERSION } from '../../src/domain/profile/consent';
import * as fc from 'fast-check';

import type { GeneratorInput } from '../../src/domain/generator/types';
import { BODY_AREAS, GOALS, LEVELS, TRAINING_STYLES } from '../../src/domain/profile/preferences';
import type { Environment, EnvironmentEquipment } from '../../src/domain/types';
import { domainCatalog } from './domain';

/** Um item do ambiente com qualquer equipamento do catálogo, quantidade e detalhes de carga. */
export const environmentItem: fc.Arbitrary<EnvironmentEquipment> = fc.record({
  equipmentId: fc.constantFrom(...domainCatalog.equipment.map((e) => e.id)),
  quantity: fc.integer({ min: 0, max: 4 }),
  availableLoadsKg: fc.option(
    fc.uniqueArray(fc.integer({ min: 1, max: 80 }), { minLength: 1, maxLength: 6 }),
    {
      nil: null,
    },
  ),
  loadStepKg: fc.option(fc.constantFrom(0.5, 1, 1.25, 2, 2.5, 5), { nil: null }),
  maxLoadKg: fc.option(fc.integer({ min: 1, max: 200 }), { nil: null }),
  safetyConfirmed: fc.boolean(),
});

/** Ambiente válido: equipamentos sem repetição, espaço e impacto quaisquer. */
export const environment: fc.Arbitrary<Environment> = fc.record({
  space: fc.constantFrom('small' as const, 'normal' as const),
  allowsImpact: fc.boolean(),
  equipment: fc.uniqueArray(environmentItem, { selector: (e) => e.equipmentId, maxLength: 20 }),
});

const ids = domainCatalog.exercises.map((e) => e.id);
const subset = (values: string[], maxLength: number) =>
  fc.uniqueArray(fc.constantFrom(...values), { maxLength });

/** Entrada válida do gerador: perfil, preferências, ambientes por dia e histórico quaisquer. */
export const generatorInput = (
  environments: fc.Arbitrary<Environment> = environment,
): fc.Arbitrary<GeneratorInput> =>
  fc.record({
    goal: fc.constantFrom(...GOALS),
    level: fc.constantFrom(...LEVELS),
    daysPerWeek: fc.integer({ min: 1, max: 6 }),
    sessionMinutes: fc.integer({ min: 20, max: 120 }),
    trainingStyle: fc.constantFrom(...TRAINING_STYLES),
    priorityMuscleIds: subset(
      domainCatalog.muscleGroups.map((m) => m.id),
      3,
    ),
    limitations: fc.uniqueArray(fc.constantFrom(...BODY_AREAS), { maxLength: 3 }),
    age: fc.integer({ min: 18, max: 90 }),
    weightKg: fc.option(fc.integer({ min: 40, max: 160 }), { nil: null }),
    heightCm: fc.option(fc.integer({ min: 140, max: 205 }), { nil: null }),
    screening: fc.constant({
      needsClearance: false,
      clearanceConfirmedAt: null,
      consentVersion: CONSENT_VERSION,
    }),
    favoriteExerciseIds: subset(ids, 10),
    blockedExerciseIds: subset(ids, 10),
    previousPlanExerciseIds: subset(ids, 20),
    dayEnvironments: fc.array(
      fc.record({
        id: fc.constantFrom('casa', 'academia', 'praca', null),
        environment: environments,
      }),
      { minLength: 1, maxLength: 3 },
    ),
    recordedLoads: fc.array(
      fc.record({
        exerciseId: fc.constantFrom(...ids),
        environmentId: fc.constantFrom('casa', 'academia', 'praca', null),
        loadKg: fc.integer({ min: 1, max: 150 }),
        recordedAt: fc.constantFrom('2027-01-01T10:00:00.000Z', '2027-02-01T10:00:00.000Z'),
      }),
      { maxLength: 30 },
    ),
    locked: fc.constant([]),
  });
