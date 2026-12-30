import * as fc from 'fast-check';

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
