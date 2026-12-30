import type { Catalog, Exercise, MovementPattern, MuscleSlug } from '../types';
import { generatorConfig, type DayKind, type Slot } from './config';
import type { ExerciseRole, GeneratorInput } from './types';

const { olderAdultAge, olderAdultSlot, weightLossSlot, slots } = generatorConfig;

export type DaySlot = Slot & { role: ExerciseRole };

const roleOf = (slot: Slot): ExerciseRole =>
  slot.patterns.includes('isolation') ? 'isolation' : 'main';

/**
 * Vagas do dia (decisão 40), mais as extras: equilíbrio ou mobilidade a partir de 60 anos (GER-21)
 * e, no emagrecimento, o cardio no fim (decisão 8). O dia de cardio e mobilidade já tem os dois.
 */
export function daySlots(kind: DayKind, input: Pick<GeneratorInput, 'age' | 'goal'>): DaySlot[] {
  const base: DaySlot[] = slots[kind].map((slot) => ({ ...slot, role: roleOf(slot) }));
  if (kind === 'cardio_mobility') return base;
  if (input.age >= olderAdultAge) base.push({ ...olderAdultSlot, role: 'balance' });
  if (input.goal === 'weight_loss') base.push({ ...weightLossSlot, role: 'cardio' });
  return base;
}

/** Músculos principais do exercício, pelo slug. */
export function primaryMuscles(exercise: Exercise, catalog: Pick<Catalog, 'muscleGroups'>) {
  const slugs = new Map(catalog.muscleGroups.map((m) => [m.id, m.slug]));
  return exercise.muscles
    .filter((m) => m.role === 'primary')
    .map((m) => slugs.get(m.muscleGroupId))
    .filter((slug): slug is MuscleSlug => slug !== undefined);
}

/** O exercício preenche a vaga: padrão aceito, músculo exigido e, se for o caso, só tempo. */
export function fitsSlot(
  exercise: Exercise,
  slot: Slot,
  catalog: Pick<Catalog, 'muscleGroups'>,
): boolean {
  if (!slot.patterns.includes(exercise.movementPattern)) return false;
  if (slot.timeOnly && (exercise.tracksReps || !exercise.tracksTime)) return false;
  if (!slot.muscles) return true;
  const muscles = slot.muscles;
  return primaryMuscles(exercise, catalog).some((m) => muscles.includes(m));
}

/**
 * Alternativa quando a vaga não tem opção (GER-25): padrão semelhante com um músculo da vaga como
 * principal. Isolador sem músculo definido e vagas de core, cardio e mobilidade não têm alternativa.
 */
export function fitsSimilar(
  exercise: Exercise,
  slot: Slot,
  catalog: Pick<Catalog, 'muscleGroups'>,
): boolean {
  const patterns: readonly MovementPattern[] = slot.patterns.flatMap(
    (p): readonly MovementPattern[] => generatorConfig.similarPatterns[p],
  );
  if (!patterns.includes(exercise.movementPattern)) return false;
  const muscles: readonly MuscleSlug[] = slot.muscles
    ? slot.muscles
    : slot.patterns.flatMap((p): readonly MuscleSlug[] => generatorConfig.patternMuscles[p]);
  return primaryMuscles(exercise, catalog).some((m) => muscles.includes(m));
}

/**
 * Quantas vagas do tipo de dia dá para preencher com exercícios distintos do conjunto, contando a
 * alternativa de padrão semelhante (emparelhamento máximo entre vagas e exercícios). É o "pelo
 * menos 4 exercícios distintos adequados à sua proposta" da continuação (4, item 2).
 */
export function fillableSlots(
  kind: DayKind,
  pool: readonly Exercise[],
  catalog: Pick<Catalog, 'muscleGroups'>,
): number {
  const daySlots = slots[kind];
  const options = daySlots.map((slot) =>
    pool
      .filter((e) => fitsSlot(e, slot, catalog) || fitsSimilar(e, slot, catalog))
      .map((e) => e.id),
  );
  const owner = new Map<string, number>();
  const assign = (slotIndex: number, seen: Set<string>): boolean => {
    for (const id of options[slotIndex]!) {
      if (seen.has(id)) continue;
      seen.add(id);
      const holder = owner.get(id);
      if (holder === undefined || assign(holder, seen)) {
        owner.set(id, slotIndex);
        return true;
      }
    }
    return false;
  };
  return daySlots.filter((_, i) => assign(i, new Set())).length;
}
