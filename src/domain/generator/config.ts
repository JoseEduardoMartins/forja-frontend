import type { ExperienceLevel, Goal, MovementPattern, MuscleSlug } from '../types';

/**
 * Todos os números do gerador (GER-34). Mudar qualquer valor ou o algoritmo do sorteio exige uma
 * versão nova (decisão 47): um plano guarda a versão e a semente, e só a mesma versão o reproduz.
 */
export const GENERATOR_VERSION = 'forja-gen/1';

export type DayKind =
  | 'full_body'
  | 'full_body_light'
  | 'upper'
  | 'lower'
  | 'push'
  | 'pull'
  | 'legs'
  | 'cardio_mobility';

export type Slot = { patterns: MovementPattern[]; muscle?: MuscleSlug };

const s = (patterns: MovementPattern | MovementPattern[], muscle?: MuscleSlug): Slot => ({
  patterns: Array.isArray(patterns) ? patterns : [patterns],
  ...(muscle ? { muscle } : {}),
});

const fullBody = [
  s('squat'),
  s(['horizontal_push', 'vertical_push']),
  s(['horizontal_pull', 'vertical_pull']),
  s('hinge'),
  s('core'),
  s('isolation'),
];

export const generatorConfig = {
  version: GENERATOR_VERSION,
  /** Sorteio: hash cyrb128 da semente alimentando o sfc32. */
  random: 'cyrb128+sfc32',

  /** Tabela 6.1: tipos de dia por quantidade de dias e nível. */
  split: {
    beginner: {
      1: ['full_body'],
      2: ['full_body', 'full_body'],
      3: ['full_body', 'full_body', 'full_body'],
      4: ['upper', 'lower', 'upper', 'lower'],
      5: ['upper', 'lower', 'upper', 'lower', 'full_body_light'],
      6: ['upper', 'lower', 'cardio_mobility', 'upper', 'lower', 'cardio_mobility'],
    },
    experienced: {
      1: ['full_body'],
      2: ['full_body', 'full_body'],
      3: ['push', 'pull', 'legs'],
      4: ['upper', 'lower', 'upper', 'lower'],
      5: ['upper', 'lower', 'push', 'pull', 'legs'],
      6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
    },
  } satisfies Record<'beginner' | 'experienced', Record<1 | 2 | 3 | 4 | 5 | 6, DayKind[]>>,

  /** Vagas de cada tipo de dia (decisão 40). */
  slots: {
    full_body: fullBody,
    full_body_light: fullBody.slice(0, 4),
    upper: [
      s('horizontal_push'),
      s('horizontal_pull'),
      s('vertical_push'),
      s('vertical_pull'),
      s('isolation'),
      s('isolation'),
    ],
    lower: [s('squat'), s('hinge'), s('lunge'), s('isolation'), s('core')],
    push: [
      s('horizontal_push'),
      s('horizontal_push'),
      s('vertical_push'),
      s('isolation', 'triceps'),
      s('isolation', 'shoulders'),
    ],
    pull: [
      s('vertical_pull'),
      s('horizontal_pull'),
      s('hinge'),
      s('isolation', 'biceps'),
      s('core'),
    ],
    legs: [s('squat'), s('hinge'), s('lunge'), s('isolation'), s('isolation'), s('core')],
    cardio_mobility: [s('cardio'), s('mobility'), s('mobility'), s('mobility')],
  } satisfies Record<DayKind, Slot[]>,

  /** Uma divisão só vale se cada dia tiver ao menos estes exercícios distintos (continuação, 4). */
  minExercisesPerDay: 4,

  /** Decisão 39: dificuldade máxima por nível. */
  maxDifficulty: { beginner: 1, intermediate: 2, advanced: 3 } satisfies Record<
    ExperienceLevel,
    number
  >,

  /** Pontuação do sorteio (6.2, decisões 14, 16, 41, 44). Os pesos se multiplicam. */
  weights: {
    base: 1,
    favorite: 2,
    priorityMuscle: 1.5,
    usedInPreviousPlan: 0.4,
    highImpactRisk: 0.3,
    usedEarlierThisWeek: 0.25,
    withoutMat: 0.5,
    belowCoverageTarget: 1.5,
    style: { balancedLoaded: 1.5, weightsLoaded: 2, calisthenicsBodyweight: 2 },
  },
  /** Idade (anos completos) e IMC a partir dos quais vale o peso de alto impacto. */
  olderAdultAge: 60,
  highBmi: 30,

  /** Tabela 6.3. */
  prescription: {
    strength: { reps: { min: 4, max: 6 }, sets: { min: 3, max: 5 }, rest: { min: 150, max: 180 } },
    hypertrophy: {
      reps: { min: 8, max: 12 },
      sets: { min: 3, max: 4 },
      rest: { min: 60, max: 120 },
    },
    endurance: { reps: { min: 15, max: 20 }, sets: { min: 2, max: 3 }, rest: { min: 30, max: 60 } },
    weight_loss: {
      reps: { min: 10, max: 15 },
      sets: { min: 2, max: 4 },
      rest: { min: 45, max: 75 },
    },
    general_health: {
      reps: { min: 8, max: 15 },
      sets: { min: 2, max: 3 },
      rest: { min: 60, max: 90 },
    },
  } satisfies Record<Goal, Record<'reps' | 'sets' | 'rest', { min: number; max: number }>>,
  /** Iniciante e 60+ nunca abaixo de 8 repetições; força para eles: 8–10 (decisão 6). */
  minRepsSafe: 8,
  strengthSafeReps: { min: 8, max: 10 },
  olderAdultExtraRestSeconds: 30,
  /** Isometria (só tempo): 15–30 s iniciante, 30–60 s demais. Com repetições: 3–5 × 10–20 s. */
  isometricSeconds: { beginner: { min: 15, max: 30 }, other: { min: 30, max: 60 } },
  isometricWithReps: { reps: { min: 3, max: 5 }, seconds: { min: 10, max: 20 } },
  /** Cardio do emagrecimento (decisão 42), em segundos. */
  cardioSeconds: { beginner: 600, other: 900 },

  /** Tempo estimado (6.3). */
  time: {
    warmupSeconds: 300,
    changeoverSeconds: 60,
    secondsPerRep: 4,
    /** Exercício unilateral faz cada lado: a execução dobra. */
    unilateralFactor: 2,
    /** O plano pode passar até 10% do tempo escolhido. */
    tolerance: 0.1,
  },

  /** Cobertura (continuação, 4.1). */
  coverage: {
    primary: 1,
    secondary: 0.5,
    weeklyTarget: 4,
    /** Decisão 15: sem estes padrões, o grupo fica no máximo `limited`. */
    essentialPatterns: {
      back: ['horizontal_pull', 'vertical_pull'],
      biceps: ['horizontal_pull', 'vertical_pull'],
    } satisfies Partial<Record<MuscleSlug, MovementPattern[]>>,
    /** Quantos equipamentos sugerir por grupo sem cobertura boa (COB-05). */
    suggestionsPerMuscle: 2,
  },
  /** Resumo do ambiente: até 3 itens que mais ampliariam as opções (AMB-14). */
  environmentSuggestions: 3,
} as const;

export type GeneratorConfig = typeof generatorConfig;
