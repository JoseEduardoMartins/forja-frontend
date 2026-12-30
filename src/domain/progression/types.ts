import type { Catalog, Environment, Exercise, Prescription } from '../types';

export type Effort = 'easy' | 'right' | 'hard';

/** Uma série registrada (`session_sets`). Controle desligado é `null`. */
export type SessionSet = {
  isWarmup: boolean;
  reps: number | null;
  durationS: number | null;
  loadKg: number | null;
  /** `null`: a série não foi concluída. */
  completedAt: string | null;
};

/** Um exercício de uma sessão anterior (`session_exercises`), com a prescrição da época. */
export type RecentSession = {
  sessionExerciseId: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  finishedAt: string;
  environmentId: string | null;
  prescription: Prescription;
  effort: Effort | null;
  hadPain: boolean;
  sets: SessionSet[];
};

export type ProgressionAction =
  'increase' | 'maintain' | 'decrease' | 'swap' | 'harder_variation' | 'easier_variation';

export type ProgressionVariable = 'load' | 'reps' | 'time';

/** Por que a sugestão foi feita; vai para `reason_code`. */
export type ReasonCode =
  | 'pain'
  | 'insufficient_data'
  | 'no_comparable_session'
  | 'all_at_max'
  | 'easy_twice'
  | 'below_min_hard'
  | 'below_min_twice'
  | 'within_range'
  | 'needs_extra_for_big_jump'
  | 'session_limit'
  | 'slower_tempo'
  | 'cannot_reduce';

export type ProgressionSuggestion = {
  action: ProgressionAction;
  variable: ProgressionVariable | null;
  /**
   * Carga em kg. Para repetições e tempo, o máximo da faixa: aceitar muda a faixa para terminar no
   * valor sugerido, com a mesma largura.
   */
  currentValue: number | null;
  suggestedValue: number | null;
  suggestedExerciseId: string | null;
  reasonCode: ReasonCode;
  /** A meta do próximo treino ("meta volta a 8"); `null` quando nada muda além do sugerido. */
  goal: { variable: 'reps' | 'time'; value: number } | null;
  /** O motivo e a sugestão em texto (PRO-41). */
  message: string;
  algorithmVersion: string;
};

export type ProgressionOptions = {
  exercise: Exercise;
  /** Exercício avulso da sessão não tem e não recebe sugestão (decisão 11). */
  workoutExerciseId: string | null;
  catalog: Catalog;
  /** O ambiente do treino, onde as cargas e as variações precisam existir. */
  environment: Environment;
  environmentId: string | null;
  /** Limite do cardio (decisão 17). */
  sessionMinutes: number;
  limitations: readonly string[];
  blockedExerciseIds: readonly string[];
};
