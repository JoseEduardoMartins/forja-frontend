import { generatorConfig } from '../generator/config';
import type { Catalog, Environment, Exercise } from '../types';
import { unavailability, usableEquipment } from './availability';

export type EquipmentGain = { equipmentId: string; gained: Exercise[] };

/** Quantidade que um equipamento precisa ter para atender todo exercício que o pede. */
function neededQuantity(catalog: Catalog, equipmentId: string): number {
  let needed = 1;
  for (const exercise of catalog.exercises)
    for (const group of exercise.equipmentOptions)
      for (const requirement of group)
        if (requirement.equipmentId === equipmentId)
          needed = Math.max(needed, requirement.minQuantity);
  return needed;
}

/**
 * O que cada equipamento ausente liberaria se fosse acrescentado sozinho, do que mais libera para o
 * que menos libera (empate: ordem do catálogo). Objetos improvisados nunca são sugeridos: o item
 * entra sem confirmação de segurança e, assim, não conta (AMB-06), então não libera nada.
 * `relevant` limita aos exercícios que interessam (um músculo).
 */
export function equipmentGains(
  catalog: Catalog,
  environment: Environment,
  relevant: (exercise: Exercise) => boolean = () => true,
): EquipmentGain[] {
  const usable = usableEquipment(environment, catalog.equipment);
  const blocked = catalog.exercises.filter(
    (e) => relevant(e) && unavailability(e, environment, usable) === 'equipment',
  );
  const gains: EquipmentGain[] = [];
  for (const equipment of catalog.equipment) {
    if ((usable.get(equipment.id) ?? 0) > 0) continue;
    const added: Environment = {
      ...environment,
      equipment: [
        ...environment.equipment,
        {
          equipmentId: equipment.id,
          quantity: neededQuantity(catalog, equipment.id),
          availableLoadsKg: null,
          loadStepKg: null,
          maxLoadKg: null,
          safetyConfirmed: false,
        },
      ],
    };
    const addedUsable = usableEquipment(added, catalog.equipment);
    const gained = blocked.filter((e) => unavailability(e, added, addedUsable) === null);
    if (gained.length > 0) gains.push({ equipmentId: equipment.id, gained });
  }
  // A ordenação é estável: empates ficam na ordem do catálogo.
  return gains.sort((a, b) => b.gained.length - a.gained.length);
}

/** Até 3 itens que mais ampliariam as opções do ambiente (AMB-14), sem links nem propaganda. */
export function topEquipmentSuggestions(catalog: Catalog, environment: Environment): string[] {
  return equipmentGains(catalog, environment)
    .slice(0, generatorConfig.environmentSuggestions)
    .map((gain) => gain.equipmentId);
}
