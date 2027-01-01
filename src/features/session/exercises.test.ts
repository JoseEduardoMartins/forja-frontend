import type { DayEnvironment } from '@/domain/generator/types';
import { environmentSnapshot } from '@/domain/tracking/snapshot';
import type { LocalData } from '@/features/sync/LocalDataProvider';

import { sessionEnvironment } from './exercises';

const live: DayEnvironment = {
  id: 'casa',
  environment: {
    space: 'normal',
    allowsImpact: true,
    equipment: [
      {
        equipmentId: 'banco',
        quantity: 1,
        availableLoadsKg: null,
        loadStepKg: null,
        maxLoadKg: null,
        safetyConfirmed: false,
      },
    ],
  },
};

/** A "Casa" como está agora: ganhou um banco depois de a sessão começar. */
function repositories(saved: boolean) {
  return {
    generation: { environment: () => live },
    environments: {
      get: () => (saved ? { id: 'casa', space: 'normal', allowsImpact: true } : null),
    },
  } as unknown as LocalData['repositories'];
}

const copy = environmentSnapshot('Casa', [
  {
    equipmentId: 'colchonete',
    quantity: 1,
    availableLoadsKg: null,
    loadStepKg: null,
    maxLoadKg: null,
    safetyConfirmedAt: null,
  },
]);

describe('o ambiente da sessão (decisão 119)', () => {
  it('decisão 119: vale o que foi copiado ao começar, não o ambiente como está agora', () => {
    expect(
      sessionEnvironment(repositories(true), { environmentId: 'casa', environmentSnapshot: copy }),
    ).toEqual({
      id: 'casa',
      environment: {
        space: 'normal',
        allowsImpact: true,
        equipment: [
          {
            equipmentId: 'colchonete',
            quantity: 1,
            availableLoadsKg: null,
            loadStepKg: null,
            maxLoadKg: null,
            safetyConfirmed: false,
          },
        ],
      },
    });
  });

  it('decisão 119: ambiente excluído depois de começar fica com espaço pequeno e sem impacto', () => {
    const day = sessionEnvironment(repositories(false), {
      environmentId: 'casa',
      environmentSnapshot: copy,
    });
    expect(day?.environment).toMatchObject({ space: 'small', allowsImpact: false });
    expect(day?.environment.equipment.map((e) => e.equipmentId)).toEqual(['colchonete']);
  });

  it('decisão 96: sessão sem cópia usa o ambiente do dia', () => {
    expect(
      sessionEnvironment(repositories(true), { environmentId: null, environmentSnapshot: null }),
    ).toBe(live);
  });
});
