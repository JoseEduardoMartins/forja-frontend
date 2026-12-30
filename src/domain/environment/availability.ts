import type { Catalog, Environment, Equipment, EquipmentRequirement, Exercise } from '../types';

/** O que o ambiente oferece de fato: quantidade por equipamento. */
export type Usable = ReadonlyMap<string, number>;

/**
 * Equipamentos que contam no ambiente. Objeto improvisado só conta marcado **e** confirmado como
 * seguro (AMB-06); nunca se presume que o usuário o tenha.
 */
export function usableEquipment(environment: Environment, equipment: readonly Equipment[]): Usable {
  const improvised = new Set(equipment.filter((e) => e.isImprovised).map((e) => e.id));
  const usable = new Map<string, number>();
  for (const item of environment.equipment) {
    if (item.quantity <= 0) continue;
    if (improvised.has(item.equipmentId) && !item.safetyConfirmed) continue;
    usable.set(item.equipmentId, (usable.get(item.equipmentId) ?? 0) + item.quantity);
  }
  return usable;
}

/** Um grupo está completo quando todos os itens existem na quantidade mínima (AMB-01, AMB-04). */
const groupSatisfied = (group: readonly EquipmentRequirement[], usable: Usable) =>
  group.every((item) => (usable.get(item.equipmentId) ?? 0) >= item.minQuantity);

/** As combinações atendidas, na ordem do catálogo; grupos diferentes são alternativas (AMB-02). */
export function satisfiedOptions(exercise: Exercise, usable: Usable): EquipmentRequirement[][] {
  return exercise.equipmentOptions.filter((group) => groupSatisfied(group, usable));
}

/** Sem requisitos, o exercício pede só corpo e chão e serve em qualquer ambiente (AMB-03). */
export function hasEquipmentFor(exercise: Exercise, usable: Usable): boolean {
  return exercise.equipmentOptions.length === 0 || satisfiedOptions(exercise, usable).length > 0;
}

export type Unavailability = 'equipment' | 'space' | 'impact';

/**
 * Por que o exercício não pode ser feito neste ambiente, ou `null` se pode. Espaço pequeno
 * elimina o que precisa de espaço normal; sem poder saltar ou fazer barulho, nenhum alto impacto
 * (AMB-07). A falta de colchonete nunca elimina (AMB-05).
 */
export function unavailability(
  exercise: Exercise,
  environment: Environment,
  usable: Usable,
): Unavailability | null {
  if (!hasEquipmentFor(exercise, usable)) return 'equipment';
  if (exercise.spaceRequired === 'normal' && environment.space === 'small') return 'space';
  if (exercise.impact === 'high' && !environment.allowsImpact) return 'impact';
  return null;
}

/** Exercícios possíveis no ambiente, na ordem do catálogo. */
export function availableExercises(catalog: Catalog, environment: Environment): Exercise[] {
  const usable = usableEquipment(environment, catalog.equipment);
  return catalog.exercises.filter((e) => unavailability(e, environment, usable) === null);
}

export const MAT_SLUG = 'mat';

/** Deitado ou ajoelhado sem colchonete: continua possível, com prioridade menor (decisão 14). */
export function missingMat(exercise: Exercise, usable: Usable, equipment: readonly Equipment[]) {
  if (!exercise.prefersMat) return false;
  const mat = equipment.find((e) => e.slug === MAT_SLUG);
  return !mat || (usable.get(mat.id) ?? 0) === 0;
}
