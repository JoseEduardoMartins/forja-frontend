import type { TrainingPreferences } from '../profile/preferences';
import type { ScreeningStatus } from '../profile/screening';
import type { Environment, Prescription } from '../types';
import type { DayKind } from './config';
import type { MuscleCoverage } from './coverage';

/** O ambiente de um dia (decisão 25); `id` é o de `training_environments`. */
export type DayEnvironment = { id: string | null; environment: Environment };

/** Uma carga registrada antes, com o ambiente onde foi feita (máquinas só valem nele). */
export type RecordedLoad = {
  exerciseId: string;
  environmentId: string | null;
  loadKg: number;
  recordedAt: string;
};

/** Exercício travado (`is_locked`): fica ao gerar de novo, se ainda passar no filtro (GER-15). */
export type LockedExercise = { dayIndex: number; exerciseId: string; prescription: Prescription };

export type GeneratorInput = TrainingPreferences & {
  /** Anos completos na data da geração. */
  age: number;
  weightKg: number | null;
  heightCm: number | null;
  screening: ScreeningStatus | null;
  favoriteExerciseIds: string[];
  blockedExerciseIds: string[];
  previousPlanExerciseIds: string[];
  /** Um ambiente por dia, na ordem dos dias; com menos itens que dias, a lista se repete. */
  dayEnvironments: DayEnvironment[];
  recordedLoads: RecordedLoad[];
  locked: LockedExercise[];
};

/** O papel do exercício no dia: decide o que sai primeiro no ajuste ao tempo. */
export type ExerciseRole = 'main' | 'isolation' | 'cardio' | 'balance';

export type PlannedExercise = {
  exerciseId: string;
  role: ExerciseRole;
  prescription: Prescription;
  /** Orientação de carga, quando não há carga registrada (GER-22). */
  loadHint: string | null;
  isLocked: boolean;
};

export type PlannedDay = {
  kind: DayKind;
  name: string;
  environmentId: string | null;
  exercises: PlannedExercise[];
  estimatedSeconds: number;
};

export type PlanWarning =
  | { code: 'split_fallback'; message: string }
  | { code: 'slot_omitted'; dayIndex: number; message: string }
  | { code: 'time_trimmed'; dayIndex: number; message: string }
  | { code: 'locked_unavailable'; dayIndex: number; exerciseId: string; message: string }
  | { code: 'coverage_limited'; message: string }
  | { code: 'coverage_below_target'; message: string };

export type GeneratedPlan = {
  seed: string;
  generatorVersion: string;
  generationInput: GeneratorInput;
  days: PlannedDay[];
  coverage: MuscleCoverage[];
  warnings: PlanWarning[];
};

export type GenerationResult =
  | { ok: true; plan: GeneratedPlan }
  | { ok: false; reason: 'screening_missing' | 'clearance_required'; message: string };
