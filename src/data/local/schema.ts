/**
 * Banco local (SQLite) do aparelho: a cópia de trabalho das telas (continuação, seção 2.1).
 *
 * As 22 tabelas sincronizadas têm exatamente as colunas do Postgres, na lista fixa de
 * `src/data/sync/sync-tables.json` (SIN-29). Tipos no SQLite:
 * - uuid, datas e horários: texto (ISO 8601, em UTC; o servidor manda microssegundos).
 * - boolean: inteiro 0/1.
 * - jsonb e listas (uuid[], numeric[]): texto JSON.
 * - numeric: real.
 *
 * Cada aparelho guarda só os dados de um usuário (um arquivo por conta), então as chaves
 * estrangeiras compostas com user_id do Postgres viram chaves simples aqui. Os CHECK dos controles
 * repetem os do Postgres (CTL-08); as demais regras de valor ficam na validação do app (Fase 4) e no
 * servidor, que recusa o envio.
 *
 * Além delas: `sync_outbox` (fila de envio), `sync_cursors` (um cursor por tabela) e `local_meta`.
 */
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

const timestamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
};

const bool = (name: string) => integer(name, { mode: 'boolean' });
const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>();

const LOAD_MODES = `('total', 'per_side', 'added', 'assisted')`;

// ---------------------------------------------------------------------------------------------
// Catálogo (o global vem embutido no app e é atualizado pela sincronização)

export const muscleGroups = sqliteTable('muscle_groups', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  ...timestamps,
});

export const equipment = sqliteTable('equipment', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  isImprovised: bool('is_improvised').notNull().default(false),
  defaultLoadStepKg: real('default_load_step_kg'),
  ...timestamps,
});

export const exerciseFamilies = sqliteTable('exercise_families', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  ...timestamps,
});

export const exercises = sqliteTable(
  'exercises',
  {
    id: text('id').primaryKey(),
    // null = catálogo global; senão, exercício próprio do usuário.
    ownerId: text('owner_id'),
    slug: text('slug'),
    name: text('name').notNull(),
    instructions: text('instructions').notNull().default(''),
    movementPattern: text('movement_pattern').notNull(),
    difficulty: integer('difficulty').notNull(),
    impact: text('impact').notNull(),
    isCompound: bool('is_compound').notNull().default(false),
    isUnilateral: bool('is_unilateral').notNull().default(false),
    tracksReps: bool('tracks_reps').notNull(),
    tracksTime: bool('tracks_time').notNull(),
    tracksLoad: bool('tracks_load').notNull(),
    loadMode: text('load_mode').notNull().default('total'),
    spaceRequired: text('space_required').notNull().default('small'),
    prefersMat: bool('prefers_mat').notNull().default(false),
    familyId: text('family_id').references(() => exerciseFamilies.id),
    familyLevel: integer('family_level'),
    isActive: bool('is_active').notNull().default(true),
    ...timestamps,
  },
  (t) => [
    check('exercises_reps_or_time', sql`${t.tracksReps} or ${t.tracksTime}`),
    check('exercises_load_mode', sql`${t.loadMode} in ${sql.raw(LOAD_MODES)}`),
  ],
);

export const exerciseMuscles = sqliteTable(
  'exercise_muscles',
  {
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    muscleGroupId: text('muscle_group_id')
      .notNull()
      .references(() => muscleGroups.id),
    role: text('role').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.exerciseId, t.muscleGroupId] })],
);

// Itens com o mesmo option_group são necessários juntos; grupos diferentes são alternativas.
export const exerciseEquipment = sqliteTable(
  'exercise_equipment',
  {
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    optionGroup: integer('option_group').notNull(),
    equipmentId: text('equipment_id')
      .notNull()
      .references(() => equipment.id),
    minQuantity: integer('min_quantity').notNull().default(1),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.exerciseId, t.optionGroup, t.equipmentId] })],
);

export const exerciseContraindications = sqliteTable(
  'exercise_contraindications',
  {
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    bodyArea: text('body_area').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.exerciseId, t.bodyArea] })],
);

// ---------------------------------------------------------------------------------------------
// Usuário

export const profiles = sqliteTable('profiles', {
  userId: text('user_id').primaryKey(),
  name: text('name'),
  birthDate: text('birth_date'),
  heightCm: real('height_cm'),
  sex: text('sex'),
  experienceLevel: text('experience_level'),
  onboardingCompletedAt: text('onboarding_completed_at'),
  ...timestamps,
});

export const bodyMeasurements = sqliteTable('body_measurements', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  weightKg: real('weight_kg').notNull(),
  measuredAt: text('measured_at').notNull(),
  ...timestamps,
});

export const trainingPreferences = sqliteTable('training_preferences', {
  userId: text('user_id').primaryKey(),
  goal: text('goal').notNull(),
  daysPerWeek: integer('days_per_week').notNull(),
  sessionMinutes: integer('session_minutes').notNull(),
  trainingStyle: text('training_style').notNull().default('balanced'),
  priorityMuscleIds: json<string[]>('priority_muscle_ids').notNull().default([]),
  ...timestamps,
});

export const healthScreenings = sqliteTable('health_screenings', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  answers: json<Record<string, unknown>>('answers').notNull(),
  needsClearance: bool('needs_clearance').notNull(),
  clearanceConfirmedAt: text('clearance_confirmed_at'),
  consentVersion: text('consent_version').notNull(),
  consentedAt: text('consented_at').notNull(),
  ...timestamps,
});

export const userLimitations = sqliteTable('user_limitations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  bodyArea: text('body_area').notNull(),
  notes: text('notes'),
  ...timestamps,
});

export const userExercisePreferences = sqliteTable(
  'user_exercise_preferences',
  {
    userId: text('user_id').notNull(),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    preference: text('preference').notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.exerciseId] })],
);

export const trainingEnvironments = sqliteTable('training_environments', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  space: text('space').notNull().default('normal'),
  allowsImpact: bool('allows_impact').notNull().default(true),
  isDefault: bool('is_default').notNull().default(false),
  ...timestamps,
});

export const environmentEquipment = sqliteTable(
  'environment_equipment',
  {
    environmentId: text('environment_id')
      .notNull()
      .references(() => trainingEnvironments.id),
    equipmentId: text('equipment_id')
      .notNull()
      .references(() => equipment.id),
    userId: text('user_id').notNull(),
    quantity: integer('quantity').notNull().default(1),
    availableLoadsKg: json<number[]>('available_loads_kg'),
    loadStepKg: real('load_step_kg'),
    maxLoadKg: real('max_load_kg'),
    safetyConfirmedAt: text('safety_confirmed_at'),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.environmentId, t.equipmentId] })],
);

// ---------------------------------------------------------------------------------------------
// Planejamento

export const workoutPlans = sqliteTable('workout_plans', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  status: text('status').notNull(),
  source: text('source').notNull(),
  seed: text('seed'),
  generatorVersion: text('generator_version'),
  generationInput: json<Record<string, unknown>>('generation_input'),
  ...timestamps,
});

export const workouts = sqliteTable('workouts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  planId: text('plan_id')
    .notNull()
    .references(() => workoutPlans.id),
  name: text('name').notNull(),
  position: integer('position').notNull(),
  estimatedMinutes: integer('estimated_minutes'),
  environmentId: text('environment_id').references(() => trainingEnvironments.id),
  ...timestamps,
});

export const workoutExercises = sqliteTable(
  'workout_exercises',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    workoutId: text('workout_id')
      .notNull()
      .references(() => workouts.id),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    sets: integer('sets').notNull(),
    tracksReps: bool('tracks_reps').notNull(),
    tracksTime: bool('tracks_time').notNull(),
    tracksLoad: bool('tracks_load').notNull(),
    loadMode: text('load_mode'),
    repsMin: integer('reps_min'),
    repsMax: integer('reps_max'),
    durationMinS: integer('duration_min_s'),
    durationMaxS: integer('duration_max_s'),
    targetLoadKg: real('target_load_kg'),
    restS: integer('rest_s').notNull().default(60),
    notes: text('notes'),
    isLocked: bool('is_locked').notNull().default(false),
    ...timestamps,
  },
  // Os mesmos CHECK do Postgres (seção 2 do original): repetições ou tempo; controle desligado é
  // NULL; faixa obrigatória com o controle ligado; carga ligada exige o significado (load_mode).
  (t) => [
    check('workout_exercises_sets', sql`${t.sets} between 1 and 10`),
    check('workout_exercises_rest', sql`${t.restS} between 0 and 1800`),
    check('workout_exercises_reps_or_time', sql`${t.tracksReps} or ${t.tracksTime}`),
    check(
      'workout_exercises_reps_range',
      sql`case when ${t.tracksReps}
        then ${t.repsMin} is not null and ${t.repsMax} is not null and ${t.repsMin} >= 1
          and ${t.repsMin} <= ${t.repsMax} and ${t.repsMax} <= 100
        else ${t.repsMin} is null and ${t.repsMax} is null end`,
    ),
    check(
      'workout_exercises_duration_range',
      sql`case when ${t.tracksTime}
        then ${t.durationMinS} is not null and ${t.durationMaxS} is not null and ${t.durationMinS} >= 1
          and ${t.durationMinS} <= ${t.durationMaxS} and ${t.durationMaxS} <= 14400
        else ${t.durationMinS} is null and ${t.durationMaxS} is null end`,
    ),
    check(
      'workout_exercises_load',
      sql`case when ${t.tracksLoad}
        then ${t.loadMode} is not null and ${t.loadMode} in ${sql.raw(LOAD_MODES)}
          and (${t.targetLoadKg} is null or ${t.targetLoadKg} between 0 and 1000)
        else ${t.loadMode} is null and ${t.targetLoadKg} is null end`,
    ),
  ],
);

// ---------------------------------------------------------------------------------------------
// Execução (a sessão guarda cópias: editar o treino não muda o histórico)

export const workoutSessions = sqliteTable(
  'workout_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    workoutId: text('workout_id').references(() => workouts.id),
    environmentId: text('environment_id').references(() => trainingEnvironments.id),
    environmentSnapshot: json<Record<string, unknown>>('environment_snapshot'),
    workoutNameSnapshot: text('workout_name_snapshot').notNull(),
    status: text('status').notNull(),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    notes: text('notes'),
    ...timestamps,
  },
  // O histórico vem em páginas, da mais recente para a mais antiga (decisão 139, PERF-02).
  (t) => [index('workout_sessions_user_started').on(t.userId, t.startedAt, t.id)],
);

export const sessionExercises = sqliteTable('session_exercises', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  sessionId: text('session_id')
    .notNull()
    .references(() => workoutSessions.id),
  exerciseId: text('exercise_id')
    .notNull()
    .references(() => exercises.id),
  workoutExerciseId: text('workout_exercise_id').references(() => workoutExercises.id),
  exerciseNameSnapshot: text('exercise_name_snapshot').notNull(),
  position: integer('position').notNull(),
  prescriptionSnapshot: json<Record<string, unknown>>('prescription_snapshot').notNull(),
  effort: text('effort'),
  hadPain: bool('had_pain').notNull().default(false),
  ...timestamps,
});

export const sessionSets = sqliteTable(
  'session_sets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    sessionExerciseId: text('session_exercise_id')
      .notNull()
      .references(() => sessionExercises.id),
    setNumber: integer('set_number').notNull(),
    isWarmup: bool('is_warmup').notNull().default(false),
    reps: integer('reps'),
    durationS: integer('duration_s'),
    loadKg: real('load_kg'),
    completedAt: text('completed_at'),
    ...timestamps,
  },
  (t) => [
    check(
      'session_sets_non_negative',
      sql`coalesce(${t.reps}, 0) >= 0 and coalesce(${t.durationS}, 0) >= 0 and coalesce(${t.loadKg}, 0) >= 0`,
    ),
  ],
);

export const progressionSuggestions = sqliteTable('progression_suggestions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  workoutExerciseId: text('workout_exercise_id')
    .notNull()
    .references(() => workoutExercises.id),
  sessionExerciseId: text('session_exercise_id')
    .notNull()
    .unique()
    .references(() => sessionExercises.id),
  action: text('action').notNull(),
  variable: text('variable'),
  currentValue: real('current_value'),
  suggestedValue: real('suggested_value'),
  suggestedExerciseId: text('suggested_exercise_id').references(() => exercises.id),
  reasonCode: text('reason_code').notNull(),
  // O texto mostrado ao criar a sugestão: motivo e o que fazer (PRO-41).
  message: text('message').notNull(),
  status: text('status').notNull().default('pending'),
  algorithmVersion: text('algorithm_version').notNull(),
  ...timestamps,
});

// ---------------------------------------------------------------------------------------------
// Sincronização (só no aparelho)

/**
 * Fila de envio (continuação, seção 2.3). Cada gravação local e seu item entram na mesma
 * transação. A ordem de envio é a de inserção (rowid). O item sai só depois da confirmação.
 */
export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    mutationId: text('mutation_id').primaryKey(),
    tableName: text('table_name').notNull(),
    // Chave da linha; chaves compostas em formato canônico (valores na ordem da chave, em JSON).
    rowId: text('row_id').notNull(),
    operation: text('operation', { enum: ['upsert', 'delete'] }).notNull(),
    payload: json<Record<string, unknown>>('payload').notNull(),
    createdAt: text('created_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    status: text('status', { enum: ['pending', 'blocked'] })
      .notNull()
      .default('pending'),
  },
  (t) => [
    check('sync_outbox_operation', sql`${t.operation} in ('upsert', 'delete')`),
    check('sync_outbox_status', sql`${t.status} in ('pending', 'blocked')`),
  ],
);

/** Um cursor de recebimento por tabela: o "next" da última página aplicada. */
export const syncCursors = sqliteTable('sync_cursors', {
  tableName: text('table_name').primaryKey(),
  // Texto exato do servidor: tem microssegundos, que um Date perderia.
  afterUpdatedAt: text('after_updated_at'),
  afterKey: json<unknown[]>('after_key'),
});

/** Valores locais do aparelho, como a versão do catálogo embutido já aplicada. */
export const localMeta = sqliteTable('local_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
