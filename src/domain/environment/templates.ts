import type { Catalog, Environment } from '../types';

export type EnvironmentTemplate = {
  slug: string;
  name: string;
  description: string;
  type: 'gym' | 'home' | 'condo' | 'outdoor' | 'other';
  needsReview: boolean;
  equipment: { equipmentId: string; quantity: number }[];
};

/**
 * Ponto de partida do cadastro (continuação, 3.1): o modelo só preenche a lista, que o usuário
 * corrige depois (AMB-11). Nunca inclui objeto improvisado (AMB-12), nem detalhes de carga
 * (AMB-13): os limites ficam vazios até o usuário informar.
 */
export function environmentFromTemplate(
  template: EnvironmentTemplate,
  catalog: Pick<Catalog, 'equipment'>,
): Environment {
  const improvised = new Set(catalog.equipment.filter((e) => e.isImprovised).map((e) => e.id));
  return {
    space: 'normal',
    allowsImpact: true,
    equipment: template.equipment
      .filter((e) => !improvised.has(e.equipmentId))
      .map((e) => ({
        equipmentId: e.equipmentId,
        quantity: e.quantity,
        availableLoadsKg: null,
        loadStepKg: null,
        maxLoadKg: null,
        safetyConfirmed: false,
      })),
  };
}
