import { LOAD_MODES } from '../controls/schema';
import type { BODY_AREAS } from '../profile/preferences';
import type { Exercise, Impact, LoadMode, MovementPattern } from '../types';

type BodyArea = (typeof BODY_AREAS)[number];
type Difficulty = '1' | '2' | '3';

/** Os limites do Postgres em `exercises` (nome 1–100, instruções até 2.000). */
export const CUSTOM_EXERCISE_LIMITS = { name: 100, instructions: 2000 } as const;

/**
 * O formulário do exercício próprio (decisão 92): nome, padrão, dificuldade, impacto, músculos
 * (pelo menos um principal), controles, significado da carga, os equipamentos de uma combinação
 * (vazio = corpo e chão) e as áreas a evitar. Instruções são opcionais.
 */
export type CustomExerciseForm = {
  name: string;
  instructions: string;
  movementPattern: MovementPattern | null;
  difficulty: Difficulty | null;
  impact: Impact | null;
  primaryMuscleIds: string[];
  secondaryMuscleIds: string[];
  reps: boolean;
  time: boolean;
  load: boolean;
  loadMode: LoadMode;
  equipmentIds: string[];
  avoidAreas: BodyArea[];
};

/** O que o repositório grava. */
export type CustomExerciseDraft = {
  name: string;
  instructions: string;
  movementPattern: MovementPattern;
  difficulty: 1 | 2 | 3;
  impact: Impact;
  tracksReps: boolean;
  tracksTime: boolean;
  tracksLoad: boolean;
  loadMode: LoadMode;
  muscles: { muscleGroupId: string; role: 'primary' | 'secondary' }[];
  equipmentIds: string[];
  contraindications: BodyArea[];
};

export const CUSTOM_EXERCISE_MESSAGES = {
  name: `Dê um nome de até ${CUSTOM_EXERCISE_LIMITS.name} caracteres.`,
  instructions: `Use até ${CUSTOM_EXERCISE_LIMITS.instructions} caracteres nas instruções.`,
  movementPattern: 'Escolha o padrão de movimento.',
  difficulty: 'Escolha a dificuldade.',
  impact: 'Escolha o impacto.',
  muscles: 'Marque pelo menos um músculo principal.',
  controls: 'Repetições ou tempo precisa ficar ligado.',
} as const;

export type CustomExerciseField = keyof typeof CUSTOM_EXERCISE_MESSAGES;

export function emptyCustomForm(): CustomExerciseForm {
  return {
    name: '',
    instructions: '',
    movementPattern: null,
    difficulty: null,
    impact: null,
    primaryMuscleIds: [],
    secondaryMuscleIds: [],
    reps: true,
    time: false,
    load: false,
    loadMode: 'total',
    equipmentIds: [],
    avoidAreas: [],
  };
}

/** O exercício gravado no formulário, para editar. Equipamentos da primeira combinação. */
export function formFromExercise(exercise: Exercise): CustomExerciseForm {
  const byRole = (role: 'primary' | 'secondary') =>
    exercise.muscles.filter((m) => m.role === role).map((m) => m.muscleGroupId);
  return {
    name: exercise.name,
    instructions: exercise.instructions,
    movementPattern: exercise.movementPattern,
    difficulty: String(exercise.difficulty) as Difficulty,
    impact: exercise.impact,
    primaryMuscleIds: byRole('primary'),
    secondaryMuscleIds: byRole('secondary'),
    reps: exercise.tracksReps,
    time: exercise.tracksTime,
    load: exercise.tracksLoad,
    loadMode: exercise.loadMode,
    equipmentIds: (exercise.equipmentOptions[0] ?? []).map((r) => r.equipmentId),
    avoidAreas: exercise.contraindications as BodyArea[],
  };
}

/** Marca ou desmarca um músculo num papel; marcar num papel tira do outro. */
export function toggleMuscle(
  form: CustomExerciseForm,
  muscleGroupId: string,
  role: 'primary' | 'secondary',
): CustomExerciseForm {
  const primary = form.primaryMuscleIds.filter((id) => id !== muscleGroupId);
  const secondary = form.secondaryMuscleIds.filter((id) => id !== muscleGroupId);
  const current = role === 'primary' ? form.primaryMuscleIds : form.secondaryMuscleIds;
  if (current.includes(muscleGroupId)) {
    return { ...form, primaryMuscleIds: primary, secondaryMuscleIds: secondary };
  }
  return role === 'primary'
    ? { ...form, primaryMuscleIds: [...primary, muscleGroupId], secondaryMuscleIds: secondary }
    : { ...form, primaryMuscleIds: primary, secondaryMuscleIds: [...secondary, muscleGroupId] };
}

export function parseCustomExercise(
  form: CustomExerciseForm,
):
  | { ok: true; draft: CustomExerciseDraft }
  | { ok: false; errors: Partial<Record<CustomExerciseField, string>> } {
  const errors: Partial<Record<CustomExerciseField, string>> = {};
  const name = form.name.trim();
  const instructions = form.instructions.trim();
  if (name.length < 1 || name.length > CUSTOM_EXERCISE_LIMITS.name) {
    errors.name = CUSTOM_EXERCISE_MESSAGES.name;
  }
  if (instructions.length > CUSTOM_EXERCISE_LIMITS.instructions) {
    errors.instructions = CUSTOM_EXERCISE_MESSAGES.instructions;
  }
  if (!form.movementPattern) errors.movementPattern = CUSTOM_EXERCISE_MESSAGES.movementPattern;
  if (!form.difficulty) errors.difficulty = CUSTOM_EXERCISE_MESSAGES.difficulty;
  if (!form.impact) errors.impact = CUSTOM_EXERCISE_MESSAGES.impact;
  if (form.primaryMuscleIds.length === 0) errors.muscles = CUSTOM_EXERCISE_MESSAGES.muscles;
  if (!form.reps && !form.time) errors.controls = CUSTOM_EXERCISE_MESSAGES.controls;
  if (!form.movementPattern || !form.difficulty || !form.impact || Object.keys(errors).length) {
    return { ok: false, errors };
  }
  const secondary = form.secondaryMuscleIds.filter((id) => !form.primaryMuscleIds.includes(id));
  return {
    ok: true,
    draft: {
      name,
      instructions,
      movementPattern: form.movementPattern,
      difficulty: Number(form.difficulty) as 1 | 2 | 3,
      impact: form.impact,
      tracksReps: form.reps,
      tracksTime: form.time,
      tracksLoad: form.load,
      loadMode: form.load && LOAD_MODES.includes(form.loadMode) ? form.loadMode : 'total',
      muscles: [
        ...form.primaryMuscleIds.map((id) => ({ muscleGroupId: id, role: 'primary' as const })),
        ...secondary.map((id) => ({ muscleGroupId: id, role: 'secondary' as const })),
      ],
      equipmentIds: [...new Set(form.equipmentIds)],
      contraindications: [...new Set(form.avoidAreas)].sort(),
    },
  };
}
