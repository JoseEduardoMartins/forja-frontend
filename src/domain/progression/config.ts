/**
 * Todos os números da progressão (seção 7 do original e 5 da continuação). Cada sugestão guarda
 * `algorithm_version`: mudar um valor ou a regra exige uma versão nova.
 */
export const PROGRESSION_VERSION = 'forja-prog/1';

export const progressionConfig = {
  version: PROGRESSION_VERSION,
  /** Sessões seguidas para "Leve" e "abaixo do mínimo" (regras 3 e 4). */
  consecutiveSessions: 2,
  /** Menos desta fração das séries previstas concluídas: dados insuficientes (regra 2). */
  minCompletedRatio: 0.5,
  /** "A maioria das séries": mais desta fração das séries concluídas. */
  majorityRatio: 0.5,
  /** Cargas com 2 casas, como no banco (`numeric(8, 2)`). */
  loadPrecision: 100,
  reps: {
    /** Só repetições: +2 na faixa; acima de 20, variação mais difícil. */
    step: 2,
    ceiling: 20,
  },
  time: {
    /** Só tempo: +5 s na faixa; acima de 60 s em isometria, variação. */
    step: 5,
    isometricCeilingSeconds: 60,
  },
  repsAndTime: {
    /** +5 s por repetição até 30 s; depois +1 repetição até 5 (decisão 43). */
    secondsStep: 5,
    secondsCeiling: 30,
    repsStep: 1,
    repsCeiling: 5,
  },
  cardio: {
    /** Cardio só com tempo: +10%, até a duração da sessão (decisão 17). */
    increaseRatio: 0.1,
    secondsPerMinute: 60,
  },
  load: {
    /** Passo acima de 10% da carga atual exige antes 2 repetições ou 5 s acima do máximo. */
    maxJumpRatio: 0.1,
    bigJumpExtraReps: 2,
    bigJumpExtraSeconds: 5,
    /** Redução de 5% a 10%, em passos inteiros (PRO-34). */
    decreaseMinRatio: 0.05,
    decreaseMaxRatio: 0.1,
  },
  /** Folga para comparar frações calculadas em ponto flutuante (10% exato é permitido, PRO-19). */
  epsilon: 1e-9,
} as const;
