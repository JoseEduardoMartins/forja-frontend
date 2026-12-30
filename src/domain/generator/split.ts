import type { Catalog, ExperienceLevel, Exercise } from '../types';
import { generatorConfig, type DayKind, type DaysPerWeek } from './config';
import { fillableSlots } from './slots';

/** Tabela 6.1: tipos de dia pela quantidade de dias e pelo nível. */
export function baseSplit(level: ExperienceLevel, days: DaysPerWeek): DayKind[] {
  const table =
    level === 'beginner' ? generatorConfig.split.beginner : generatorConfig.split.experienced;
  return [...table[days]];
}

/**
 * Divisão viável (continuação, 4): cada dia precisa preencher ao menos 4 vagas da sua proposta com
 * exercícios distintos, no ambiente daquele dia; senão o plano inteiro vira corpo inteiro (GER-06).
 */
export function chooseSplit(
  level: ExperienceLevel,
  days: DaysPerWeek,
  pools: readonly (readonly Exercise[])[],
  catalog: Pick<Catalog, 'muscleGroups'>,
): { kinds: DayKind[]; fellBack: boolean } {
  const kinds = baseSplit(level, days);
  const viable = kinds.every(
    (kind, i) => fillableSlots(kind, pools[i]!, catalog) >= generatorConfig.minExercisesPerDay,
  );
  if (viable || kinds.every((k) => k === 'full_body')) return { kinds, fellBack: false };
  return { kinds: kinds.map((): DayKind => 'full_body'), fellBack: true };
}
