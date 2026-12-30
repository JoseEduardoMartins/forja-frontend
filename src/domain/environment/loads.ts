import type { Catalog, Environment, Exercise } from '../types';
import { satisfiedOptions, usableEquipment } from './availability';

export type LoadSource = {
  equipmentId: string;
  /** Pesos que existem, em ordem crescente; `null` quando o usuário não informou. */
  availableLoadsKg: number[] | null;
  /** Menor aumento: o do ambiente, senão o padrão do equipamento; `null` se nenhum. */
  stepKg: number | null;
  /** Carga máxima informada; `null` quando não informada (nada é inventado, AMB-13). */
  maxKg: number | null;
};

/**
 * De onde vem a carga de um exercício neste ambiente (decisão 46): o primeiro equipamento com carga
 * da primeira combinação atendida. Exercício sem carga ou sem combinação atendida: `null`.
 */
export function loadSource(
  exercise: Exercise,
  environment: Environment,
  catalog: Pick<Catalog, 'equipment'>,
): LoadSource | null {
  if (!exercise.tracksLoad) return null;
  const usable = usableEquipment(environment, catalog.equipment);
  const byId = new Map(catalog.equipment.map((e) => [e.id, e]));
  for (const group of satisfiedOptions(exercise, usable)) {
    for (const requirement of group) {
      const equipment = byId.get(requirement.equipmentId);
      const detail = environment.equipment.find((e) => e.equipmentId === requirement.equipmentId);
      const loads = detail?.availableLoadsKg?.length
        ? [...new Set(detail.availableLoadsKg)].sort((a, b) => a - b)
        : null;
      const stepKg = detail?.loadStepKg ?? equipment?.defaultLoadStepKg ?? null;
      if (loads === null && stepKg === null && (detail?.maxLoadKg ?? null) === null) continue;
      return {
        equipmentId: requirement.equipmentId,
        availableLoadsKg: loads,
        stepKg,
        maxKg: detail?.maxLoadKg ?? null,
      };
    }
  }
  return null;
}
