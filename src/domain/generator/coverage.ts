import { equipmentGains } from '../environment/suggest-equipment';
import { formatNumber } from '../tracking/format';
import type { Catalog, Environment, Exercise, MovementPattern, MuscleSlug } from '../types';
import { generatorConfig } from './config';

export type CoverageStatus = 'good' | 'limited' | 'none';
export type CoverageGap = 'no_exercise' | 'missing_pattern' | 'below_target';

export type MuscleCoverage = {
  muscle: MuscleSlug;
  status: CoverageStatus;
  /** Pontos da semana; `null` quando avaliado só pelo ambiente (sem plano). */
  points: number | null;
  gap: CoverageGap | null;
  /** O motivo em texto, quando não é `good` (COB-05). */
  reason: string | null;
  /** Equipamentos que mais ampliariam as opções do grupo (COB-05). */
  suggestedEquipmentIds: string[];
};

const { coverage: config } = generatorConfig;

/** Cada série vale 1 para o músculo principal e 0,5 para o secundário (COB-01). */
export function weeklyPoints(
  entries: readonly { exercise: Exercise; sets: number }[],
  catalog: Pick<Catalog, 'muscleGroups'>,
): Record<MuscleSlug, number> {
  const slugById = new Map(catalog.muscleGroups.map((m) => [m.id, m.slug]));
  const points = Object.fromEntries(catalog.muscleGroups.map((m) => [m.slug, 0])) as Record<
    MuscleSlug,
    number
  >;
  for (const { exercise, sets } of entries) {
    for (const muscle of exercise.muscles) {
      const slug = slugById.get(muscle.muscleGroupId);
      if (!slug) continue;
      points[slug] += sets * (muscle.role === 'primary' ? config.primary : config.secondary);
    }
  }
  return points;
}

const PATTERN_WORDS: Partial<Record<MovementPattern, string>> = {
  horizontal_pull: 'puxar',
  vertical_pull: 'puxar',
};

/**
 * Cobertura dos 11 grupos (decisão 15), sempre todos, mesmo os `none` (COB-04):
 * - `none`: nenhum exercício disponível tem o grupo como principal;
 * - `limited`: há, mas falta um movimento essencial que trabalhe o grupo (costas e bíceps: puxar,
 *   com o grupo como principal ou secundário) ou a semana não chega a 4 pontos;
 * - `good`: chega a 4 pontos com os padrões essenciais.
 * Sem `points` (cadastro do ambiente), só as opções contam. Falta de cobertura é aviso, nunca erro.
 */
export function assessCoverage(
  catalog: Catalog,
  environment: Environment,
  available: readonly Exercise[],
  points: Record<MuscleSlug, number> | null = null,
): MuscleCoverage[] {
  return catalog.muscleGroups.map((group) => {
    const isPrimary = (e: Exercise) =>
      e.muscles.some((m) => m.muscleGroupId === group.id && m.role === 'primary');
    const involves = (e: Exercise) => e.muscles.some((m) => m.muscleGroupId === group.id);
    const essential: readonly MovementPattern[] =
      (config.essentialPatterns as Partial<Record<MuscleSlug, readonly MovementPattern[]>>)[
        group.slug
      ] ?? [];
    const options = available.filter(isPrimary);
    // Basta um movimento essencial que trabalhe o grupo, como principal ou secundário.
    const hasEssential =
      essential.length === 0 ||
      available.some((e) => involves(e) && essential.includes(e.movementPattern));
    const weekPoints = points ? points[group.slug] : null;

    let gap: CoverageGap | null = null;
    if (options.length === 0) gap = 'no_exercise';
    else if (!hasEssential) gap = 'missing_pattern';
    else if (weekPoints !== null && weekPoints < config.weeklyTarget) gap = 'below_target';

    if (gap === null) {
      return {
        muscle: group.slug,
        status: 'good',
        points: weekPoints,
        gap,
        reason: null,
        suggestedEquipmentIds: [],
      };
    }

    const relevant =
      gap === 'missing_pattern'
        ? (e: Exercise) => involves(e) && essential.includes(e.movementPattern)
        : isPrimary;
    const suggestedEquipmentIds = equipmentGains(catalog, environment, relevant)
      .slice(0, config.suggestionsPerMuscle)
      .map((g) => g.equipmentId);
    const name = group.name.toLowerCase();
    const reason =
      gap === 'no_exercise'
        ? `Nenhum exercício disponível neste ambiente trabalha ${name} como músculo principal.`
        : gap === 'missing_pattern'
          ? `Faltam movimentos de ${PATTERN_WORDS[essential[0]!] ?? 'base'} para ${name} neste ambiente.`
          : `${group.name} recebe ${formatNumber(weekPoints!)} de ${config.weeklyTarget} pontos na semana.`;
    return {
      muscle: group.slug,
      status: gap === 'no_exercise' ? 'none' : 'limited',
      points: weekPoints,
      gap,
      reason,
      suggestedEquipmentIds,
    };
  });
}

/**
 * O aviso do documento para os grupos sem opção boa no ambiente: "Costas e bíceps terão menos
 * estímulo neste ambiente. Barra fixa ou elástico ampliariam as opções." `null` quando todos têm.
 */
export function coverageWarning(
  coverage: readonly MuscleCoverage[],
  catalog: Catalog,
): string | null {
  const weak = coverage.filter((c) => c.gap === 'no_exercise' || c.gap === 'missing_pattern');
  if (weak.length === 0) return null;
  const names = weak.map((c, i) => {
    const name = catalog.muscleGroups.find((m) => m.slug === c.muscle)!.name;
    return i === 0 ? name : name.toLowerCase();
  });
  const groups =
    names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
  const verb = names.length === 1 ? 'terá' : 'terão';
  const ids = [...new Set(weak.flatMap((c) => c.suggestedEquipmentIds))].slice(
    0,
    config.suggestionsPerMuscle,
  );
  const items = ids.map((id, i) => {
    const name = catalog.equipment.find((e) => e.id === id)!.name;
    return i === 0 ? name : name.toLowerCase();
  });
  const suggestion =
    items.length === 0
      ? ''
      : ` ${items.join(' ou ')} ${items.length === 1 ? 'ampliaria' : 'ampliariam'} as opções.`;
  return `${groups} ${verb} menos estímulo neste ambiente.${suggestion}`;
}
