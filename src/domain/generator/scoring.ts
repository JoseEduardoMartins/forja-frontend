import { missingMat, usableEquipment } from '../environment/availability';
import { loadSource } from '../environment/loads';
import { bodyMassIndex } from '../profile/bmi';
import type { Catalog, Environment, Exercise, MuscleSlug } from '../types';
import { generatorConfig } from './config';
import { primaryMuscles } from './slots';
import type { GeneratorInput } from './types';

const { weights, olderAdultAge, highBmi } = generatorConfig;

export type ScoreFactor =
  | 'favorite'
  | 'priorityMuscle'
  | 'usedInPreviousPlan'
  | 'highImpactRisk'
  | 'usedEarlierThisWeek'
  | 'withoutMat'
  | 'belowCoverageTarget'
  | 'style';

export type ScoreContext = {
  catalog: Catalog;
  environment: Environment;
  input: Pick<
    GeneratorInput,
    | 'age'
    | 'weightKg'
    | 'heightCm'
    | 'trainingStyle'
    | 'favoriteExerciseIds'
    | 'priorityMuscleIds'
    | 'previousPlanExerciseIds'
  >;
  /** Exercícios já usados em outro dia desta semana (decisão 41). */
  usedThisWeek: ReadonlySet<string>;
  /** Grupos que ainda não chegaram a 4 pontos na semana (decisão 44). */
  belowTarget: ReadonlySet<MuscleSlug>;
};

/** Exercício que permite evoluir a carga neste ambiente (continuação, 4, item 3). */
export function isLoaded(exercise: Exercise, environment: Environment, catalog: Catalog): boolean {
  return exercise.tracksLoad && loadSource(exercise, environment, catalog) !== null;
}

/** Os fatores que valem para o exercício, cada um com o seu peso. */
export function scoreFactors(exercise: Exercise, ctx: ScoreContext): [ScoreFactor, number][] {
  const { input, catalog, environment } = ctx;
  const factors: [ScoreFactor, number][] = [];
  const primaries = primaryMuscles(exercise, catalog);
  const primaryIds = exercise.muscles
    .filter((m) => m.role === 'primary')
    .map((m) => m.muscleGroupId);

  if (input.favoriteExerciseIds.includes(exercise.id)) factors.push(['favorite', weights.favorite]);
  if (primaryIds.some((id) => input.priorityMuscleIds.includes(id))) {
    factors.push(['priorityMuscle', weights.priorityMuscle]);
  }
  if (input.previousPlanExerciseIds.includes(exercise.id)) {
    factors.push(['usedInPreviousPlan', weights.usedInPreviousPlan]);
  }
  const bmi = bodyMassIndex(input.weightKg, input.heightCm);
  const atRisk = input.age >= olderAdultAge || (bmi !== null && bmi >= highBmi);
  if (exercise.impact === 'high' && atRisk)
    factors.push(['highImpactRisk', weights.highImpactRisk]);
  if (ctx.usedThisWeek.has(exercise.id)) {
    factors.push(['usedEarlierThisWeek', weights.usedEarlierThisWeek]);
  }
  if (missingMat(exercise, usableEquipment(environment, catalog.equipment), catalog.equipment)) {
    factors.push(['withoutMat', weights.withoutMat]);
  }
  if (primaries.some((m) => ctx.belowTarget.has(m))) {
    factors.push(['belowCoverageTarget', weights.belowCoverageTarget]);
  }

  // Decisão 16: calistenia prefere exercício sem carga; os demais, o que permite evoluir a carga.
  let style: number | null = null;
  if (input.trainingStyle === 'calisthenics') {
    if (!exercise.tracksLoad) style = weights.style.calisthenicsBodyweight;
  } else if (isLoaded(exercise, environment, catalog)) {
    style =
      input.trainingStyle === 'weights'
        ? weights.style.weightsLoaded
        : weights.style.balancedLoaded;
  }
  if (style !== null) factors.push(['style', style]);
  return factors;
}

/** Peso do sorteio: base 1,0 multiplicado por todos os fatores que valem (GER-10). */
export function exerciseWeight(exercise: Exercise, ctx: ScoreContext): number {
  return scoreFactors(exercise, ctx).reduce<number>((w, [, factor]) => w * factor, weights.base);
}
