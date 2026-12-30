import { generationGate, CLEARANCE_MESSAGE } from '../profile/screening';
import { createRandom, type Random } from '../random/seeded';
import type { Catalog, Exercise, MuscleSlug } from '../types';
import { generatorConfig, type DaysPerWeek } from './config';
import { assessCoverage, coverageWarning, weeklyPoints } from './coverage';
import { workoutSeconds } from './estimate';
import { eligibleExercises } from './filter';
import { dayLimitSeconds, fitToTime } from './fit-time';
import { dayName, PATTERN_LABELS } from './labels';
import { initialLoad, prescribe } from './prescription';
import { exerciseWeight, type ScoreContext } from './scoring';
import { daySlots, fitsSimilar, fitsSlot, type DaySlot } from './slots';
import { chooseSplit } from './split';
import type {
  DayEnvironment,
  GeneratedPlan,
  GenerationResult,
  GeneratorInput,
  LockedExercise,
  PlannedDay,
  PlannedExercise,
  PlanWarning,
} from './types';

const SCREENING_MISSING_MESSAGE = 'Responda à triagem de saúde antes de gerar um treino.';

type Placed = PlannedExercise & { exercise: Exercise };

/**
 * Com o exercício já usado em outro dia, prefere outro da mesma família ainda não usado na semana,
 * de nível mais próximo (continuação, 4, item 4; GER-30).
 */
export function varyInFamily(
  pick: Exercise,
  candidates: readonly Exercise[],
  usedThisWeek: ReadonlySet<string>,
): Exercise {
  if (!usedThisWeek.has(pick.id) || pick.familyId === null) return pick;
  const distance = (e: Exercise) => Math.abs((e.familyLevel ?? 0) - (pick.familyLevel ?? 0));
  const siblings = candidates
    .filter((e) => e.familyId === pick.familyId && e.id !== pick.id && !usedThisWeek.has(e.id))
    .sort((a, b) => distance(a) - distance(b) || (a.familyLevel ?? 0) - (b.familyLevel ?? 0));
  return siblings[0] ?? pick;
}

function belowTarget(placed: readonly Placed[], catalog: Catalog): Set<MuscleSlug> {
  const points = weeklyPoints(
    placed.map((p) => ({ exercise: p.exercise, sets: p.prescription.sets })),
    catalog,
  );
  return new Set(
    (Object.keys(points) as MuscleSlug[]).filter(
      (m) => points[m] < generatorConfig.coverage.weeklyTarget,
    ),
  );
}

type DayState = {
  index: number;
  day: DayEnvironment;
  pool: readonly Exercise[];
  usedThisWeek: Set<string>;
  week: Placed[];
};

function fillDay(
  slots: readonly DaySlot[],
  state: DayState,
  input: GeneratorInput,
  catalog: Catalog,
  random: Random,
  warnings: PlanWarning[],
): Placed[] {
  const { index, day, pool } = state;
  const filled: (Placed | null)[] = slots.map(() => null);
  const extras: Placed[] = [];
  const usedToday = new Set<string>();
  const byId = new Map(pool.map((e) => [e.id, e]));

  // Travados primeiro, na vaga que servem; sem vaga, no fim. Fora do filtro, saem com aviso.
  for (const locked of input.locked.filter((l) => l.dayIndex === index)) {
    if (usedToday.has(locked.exerciseId)) continue;
    const exercise = byId.get(locked.exerciseId);
    if (!exercise) {
      warnings.push({
        code: 'locked_unavailable',
        dayIndex: index,
        exerciseId: locked.exerciseId,
        message: 'Um exercício travado não está mais disponível e saiu do treino.',
      });
      continue;
    }
    const slotIndex = slots.findIndex((slot, i) => !filled[i] && fitsSlot(exercise, slot, catalog));
    const placed: Placed = {
      exercise,
      exerciseId: exercise.id,
      role: slotIndex >= 0 ? slots[slotIndex]!.role : 'main',
      prescription: { ...locked.prescription },
      loadHint: null,
      isLocked: true,
    };
    if (slotIndex >= 0) filled[slotIndex] = placed;
    else extras.push(placed);
    usedToday.add(exercise.id);
  }

  slots.forEach((slot, i) => {
    if (filled[i]) return;
    const open = pool.filter((e) => !usedToday.has(e.id));
    let candidates = open.filter((e) => fitsSlot(e, slot, catalog));
    if (candidates.length === 0) candidates = open.filter((e) => fitsSimilar(e, slot, catalog));
    if (candidates.length === 0) {
      const muscle =
        slot.muscles?.length === 1
          ? catalog.muscleGroups.find((m) => m.slug === slot.muscles![0])?.name.toLowerCase()
          : undefined;
      const what = muscle
        ? `${PATTERN_LABELS[slot.patterns[0]!]} de ${muscle}`
        : slot.patterns.map((p) => PATTERN_LABELS[p]).join(' ou ');
      warnings.push({
        code: 'slot_omitted',
        dayIndex: index,
        message: `Sem exercício de ${what} neste ambiente: a vaga ficou de fora.`,
      });
      return;
    }
    const ctx: ScoreContext = {
      catalog,
      environment: day.environment,
      input,
      usedThisWeek: state.usedThisWeek,
      belowTarget: belowTarget(state.week, catalog),
    };
    const drawn = random.pickWeighted(candidates, (e) => exerciseWeight(e, ctx)) ?? candidates[0]!;
    const exercise = varyInFamily(drawn, candidates, state.usedThisWeek);
    const prescription = prescribe(exercise, { ...input, role: slot.role });
    const load = initialLoad(exercise, day, catalog, input.recordedLoads);
    const placed: Placed = {
      exercise,
      exerciseId: exercise.id,
      role: slot.role,
      prescription: { ...prescription, loadKg: load.loadKg },
      loadHint: load.hint,
      isLocked: false,
    };
    filled[i] = placed;
    usedToday.add(exercise.id);
    state.week.push(placed);
  });

  return [...filled.filter((p): p is Placed => p !== null), ...extras];
}

/**
 * Gera o plano da semana (6.2): filtro obrigatório, divisão viável, vagas, pontuação, sorteio com
 * semente, prescrição, ajuste ao tempo e validação. Mesma entrada, catálogo, semente e versão dão
 * o mesmo plano (GER-01). Falta de opção vira aviso, nunca erro nem filtro relaxado (GER-16).
 */
export function generateWorkoutPlan(
  input: GeneratorInput,
  catalog: Catalog,
  seed: string,
): GenerationResult {
  const gate = generationGate(input.screening);
  if (!gate.allowed) {
    return {
      ok: false,
      reason: gate.reason,
      message: gate.reason === 'clearance_required' ? CLEARANCE_MESSAGE : SCREENING_MISSING_MESSAGE,
    };
  }
  if (input.dayEnvironments.length === 0) throw new Error('O gerador precisa de um ambiente.');

  const random = createRandom(seed);
  const warnings: PlanWarning[] = [];
  const days = Array.from(
    { length: input.daysPerWeek },
    (_, i) => input.dayEnvironments[i % input.dayEnvironments.length]!,
  );
  const pools = days.map((d) => eligibleExercises(catalog, d.environment, input));
  const split = chooseSplit(input.level, input.daysPerWeek as DaysPerWeek, pools, catalog);
  if (split.fellBack) {
    warnings.push({
      code: 'split_fallback',
      message:
        'O ambiente não tem exercícios para dividir o treino por grupos: o plano usa corpo inteiro.',
    });
  }

  const week: Placed[] = [];
  const usedThisWeek = new Set<string>();
  const limit = dayLimitSeconds(input.sessionMinutes);
  const finalEntries: Placed[] = [];

  const planned: PlannedDay[] = split.kinds.map((kind, index) => {
    const state: DayState = { index, day: days[index]!, pool: pools[index]!, usedThisWeek, week };
    const placed = fillDay(daySlots(kind, input), state, input, catalog, random, warnings);
    const fitted = fitToTime(placed, limit);
    if (fitted.trimmed) {
      warnings.push({
        code: 'time_trimmed',
        dayIndex: index,
        message: 'Para caber no tempo escolhido, o treino ficou com menos exercícios.',
      });
    }
    for (const p of fitted.entries) usedThisWeek.add(p.exerciseId);
    finalEntries.push(...fitted.entries);
    return {
      kind,
      name: dayName(index, kind),
      environmentId: days[index]!.id,
      exercises: fitted.entries.map(({ exercise: _exercise, ...rest }) => rest),
      estimatedSeconds: workoutSeconds(fitted.entries.map((p) => p.prescription)),
    };
  });

  // Cobertura da semana, depois do ajuste ao tempo (decisão 44): o que faltar vira aviso.
  const available = [...new Map(pools.flat().map((e) => [e.id, e])).values()];
  const points = weeklyPoints(
    finalEntries.map((p) => ({ exercise: p.exercise, sets: p.prescription.sets })),
    catalog,
  );
  const coverage = assessCoverage(catalog, days[0]!.environment, available, points);
  const limited = coverageWarning(coverage, catalog);
  if (limited) warnings.push({ code: 'coverage_limited', message: limited });
  const below = coverage.filter((c) => c.gap === 'below_target');
  if (below.length > 0) {
    const names = below.map((c) => catalog.muscleGroups.find((m) => m.slug === c.muscle)!.name);
    warnings.push({
      code: 'coverage_below_target',
      message: `Ficaram abaixo de ${generatorConfig.coverage.weeklyTarget} pontos na semana: ${names.join(', ')}.`,
    });
  }

  const plan: GeneratedPlan = {
    seed,
    generatorVersion: generatorConfig.version,
    generationInput: input,
    days: planned,
    coverage,
    warnings,
  };
  return { ok: true, plan };
}

/** Os exercícios travados do plano, para gerar de novo mantendo-os (GER-15). */
export function lockedExercises(plan: GeneratedPlan): LockedExercise[] {
  return plan.days.flatMap((day, dayIndex) =>
    day.exercises
      .filter((e) => e.isLocked)
      .map((e) => ({ dayIndex, exerciseId: e.exerciseId, prescription: e.prescription })),
  );
}
