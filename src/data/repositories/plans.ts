import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';

import { workoutSeconds } from '@/domain/generator/estimate';
import type { GeneratedPlan } from '@/domain/generator/types';
import type { LoadMode, Prescription } from '@/domain/types';
import { validatePrescription } from '@/domain/workout/edit';

import { write, type LocalContext, type Tx } from '../local/context';
import { exercises, workoutExercises, workoutPlans, workouts } from '../local/schema';
import { deleteRow, upsertRow } from '../sync/outbox';
import type { DayChange } from '@/domain/workout/environment-change';

export type WorkoutPlan = typeof workoutPlans.$inferSelect;
export type Workout = typeof workouts.$inferSelect;
export type WorkoutExercise = typeof workoutExercises.$inferSelect;
export type PlanWorkout = Workout & { exercises: WorkoutExercise[] };
export type ActivePlan = { plan: WorkoutPlan; workouts: PlanWorkout[] };

/** O que a pessoa pode mudar num exercício do treino (seção 8, item 5). */
export type ExerciseEdit = { prescription?: Prescription; notes?: string | null };

export class PlanError extends Error {
  constructor(
    readonly code: 'not_found' | 'invalid' | 'no_plan',
    message: string,
  ) {
    super(message);
    this.name = 'PlanError';
  }
}

/** Os limites de nome e posição das tabelas do Postgres. */
const LIMITS = { name: 100, workoutPosition: 20, exercisePosition: 100, notes: 1000 } as const;
const name = z.string().trim().min(1).max(LIMITS.name);
const notes = z.string().max(LIMITS.notes).nullable();

/** Prescrição do domínio → colunas (controle desligado é `null`, nunca 0). */
export function prescriptionColumns(p: Prescription) {
  return {
    sets: p.sets,
    tracksReps: p.reps !== null,
    tracksTime: p.seconds !== null,
    tracksLoad: p.loadMode !== null,
    loadMode: p.loadMode,
    repsMin: p.reps?.min ?? null,
    repsMax: p.reps?.max ?? null,
    durationMinS: p.seconds?.min ?? null,
    durationMaxS: p.seconds?.max ?? null,
    targetLoadKg: p.loadMode === null ? null : p.loadKg,
    restS: p.restSeconds,
  };
}

/** Colunas → prescrição do domínio. `isUnilateral` vem do catálogo. */
export function rowPrescription(row: WorkoutExercise, isUnilateral: boolean): Prescription {
  return {
    sets: row.sets,
    reps: row.tracksReps ? { min: row.repsMin!, max: row.repsMax! } : null,
    seconds: row.tracksTime ? { min: row.durationMinS!, max: row.durationMaxS! } : null,
    loadKg: row.tracksLoad ? row.targetLoadKg : null,
    loadMode: row.tracksLoad ? (row.loadMode as LoadMode) : null,
    restSeconds: row.restS,
    isUnilateral,
  };
}

function checkPrescription(p: Prescription) {
  const errors = validatePrescription(p);
  const first = Object.values(errors)[0];
  if (first) throw new PlanError('invalid', first);
}

/**
 * O plano ativo, seus treinos (dias) e os exercícios de cada um. Cada mudança grava na hora,
 * junto com a fila de envio, e recalcula o tempo estimado do dia.
 */
export function createPlansRepository(ctx: LocalContext) {
  const mine = <T extends { userId: unknown; deletedAt: unknown }>(t: T) =>
    and(eq(t.userId as never, ctx.userId), isNull(t.deletedAt as never));

  const activeRow = (db: Pick<Tx, 'select'>) =>
    db
      .select()
      .from(workoutPlans)
      .where(and(mine(workoutPlans), eq(workoutPlans.status, 'active')))
      .get() ?? null;

  const workoutsOf = (db: Pick<Tx, 'select'>, planId: string) =>
    db
      .select()
      .from(workouts)
      .where(and(mine(workouts), eq(workouts.planId, planId)))
      .orderBy(asc(workouts.position), asc(workouts.id))
      .all();

  const exercisesOf = (db: Pick<Tx, 'select'>, workoutId: string) =>
    db
      .select()
      .from(workoutExercises)
      .where(and(mine(workoutExercises), eq(workoutExercises.workoutId, workoutId)))
      .orderBy(asc(workoutExercises.position), asc(workoutExercises.id))
      .all();

  function load(db: Pick<Tx, 'select'>): ActivePlan | null {
    const plan = activeRow(db);
    if (!plan) return null;
    return {
      plan,
      workouts: workoutsOf(db, plan.id).map((w) => ({ ...w, exercises: exercisesOf(db, w.id) })),
    };
  }

  function requireWorkout(tx: Tx, id: string): Workout {
    const found = tx
      .select()
      .from(workouts)
      .where(and(mine(workouts), eq(workouts.id, id)))
      .get();
    if (!found) throw new PlanError('not_found', 'treino não encontrado');
    return found;
  }

  function requireExercise(tx: Tx, id: string): WorkoutExercise {
    const found = tx
      .select()
      .from(workoutExercises)
      .where(and(mine(workoutExercises), eq(workoutExercises.id, id)))
      .get();
    if (!found) throw new PlanError('not_found', 'exercício do treino não encontrado');
    return found;
  }

  function unilateral(tx: Tx, ids: string[]): Map<string, boolean> {
    if (ids.length === 0) return new Map();
    return new Map(
      tx
        .select({ id: exercises.id, isUnilateral: exercises.isUnilateral })
        .from(exercises)
        .where(inArray(exercises.id, ids))
        .all()
        .map((e) => [e.id, e.isUnilateral]),
    );
  }

  /** Reescreve as posições 0..n-1 na ordem dada e recalcula o tempo do dia. */
  function settle(tx: Tx, workoutId: string, ordered: WorkoutExercise[]) {
    const now = ctx.now();
    ordered.forEach((row, position) => {
      if (row.position !== position) {
        upsertRow(tx, ctx, 'workout_exercises', { ...row, position, updatedAt: now });
      }
    });
    const flags = unilateral(
      tx,
      ordered.map((r) => r.exerciseId),
    );
    const prescriptions = ordered.map((r) => rowPrescription(r, flags.get(r.exerciseId) ?? false));
    const minutes =
      ordered.length === 0 ? null : Math.max(1, Math.round(workoutSeconds(prescriptions) / 60));
    const workout = requireWorkout(tx, workoutId);
    if (workout.estimatedMinutes !== minutes) {
      upsertRow(tx, ctx, 'workouts', { ...workout, estimatedMinutes: minutes, updatedAt: now });
    }
  }

  function insertExercise(
    tx: Tx,
    workoutId: string,
    fields: {
      exerciseId: string;
      prescription: Prescription;
      notes?: string | null;
      isLocked?: boolean;
    },
    position: number,
  ): WorkoutExercise {
    checkPrescription(fields.prescription);
    if (position > LIMITS.exercisePosition) {
      throw new PlanError('invalid', 'o treino chegou ao limite de exercícios');
    }
    const now = ctx.now();
    const row: WorkoutExercise = {
      id: ctx.newId(),
      userId: ctx.userId,
      workoutId,
      exerciseId: fields.exerciseId,
      position,
      ...prescriptionColumns(fields.prescription),
      notes: notes.parse(fields.notes ?? null),
      isLocked: fields.isLocked ?? false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    upsertRow(tx, ctx, 'workout_exercises', row);
    return row;
  }

  /** Arquiva o plano ativo (decisão 86) e cria um novo com os dias dados. */
  function replacePlan(
    tx: Tx,
    plan: Pick<WorkoutPlan, 'name' | 'source' | 'seed' | 'generatorVersion' | 'generationInput'>,
    days: { name: string; environmentId: string | null; estimatedMinutes: number | null }[],
  ): WorkoutPlan {
    if (days.length > LIMITS.workoutPosition + 1) throw new PlanError('invalid', 'dias demais');
    const now = ctx.now();
    const previous = activeRow(tx);
    if (previous) {
      upsertRow(tx, ctx, 'workout_plans', { ...previous, status: 'archived', updatedAt: now });
    }
    const row: WorkoutPlan = {
      id: ctx.newId(),
      userId: ctx.userId,
      ...plan,
      name: name.parse(plan.name),
      status: 'active',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    upsertRow(tx, ctx, 'workout_plans', row);
    days.forEach((day, position) => {
      upsertRow(tx, ctx, 'workouts', {
        id: ctx.newId(),
        userId: ctx.userId,
        planId: row.id,
        name: name.parse(day.name),
        position,
        estimatedMinutes: day.estimatedMinutes,
        environmentId: day.environmentId,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      } satisfies Workout);
    });
    return row;
  }

  return {
    /** O plano ativo, ou `null` antes do primeiro. */
    active: (): ActivePlan | null => load(ctx.db),

    /** Grava o plano gerado aceito na prévia, arquivando o anterior (decisões 85 e 86). */
    saveGenerated(generated: GeneratedPlan, planName = 'Meu treino'): ActivePlan {
      return write(ctx, (tx) => {
        const plan = replacePlan(
          tx,
          {
            name: planName,
            source: 'generated',
            seed: generated.seed,
            generatorVersion: generated.generatorVersion,
            generationInput: generated.generationInput as unknown as Record<string, unknown>,
          },
          generated.days.map((d) => ({
            name: d.name,
            environmentId: d.environmentId,
            estimatedMinutes: Math.max(1, Math.round(d.estimatedSeconds / 60)),
          })),
        );
        workoutsOf(tx, plan.id).forEach((workout, i) => {
          generated.days[i]!.exercises.forEach((e, position) =>
            insertExercise(tx, workout.id, e, position),
          );
        });
        return load(tx)!;
      });
    },

    /** Plano manual com dias vazios, "Treino A", "Treino B"… (decisão 90). */
    createManual(input: { days: number; environmentId: string | null }): ActivePlan {
      return write(ctx, (tx) => {
        replacePlan(
          tx,
          {
            name: 'Meu treino',
            source: 'manual',
            seed: null,
            generatorVersion: null,
            generationInput: null,
          },
          Array.from({ length: input.days }, (_, i) => ({
            name: `Treino ${String.fromCharCode(65 + i)}`,
            environmentId: input.environmentId,
            estimatedMinutes: null,
          })),
        );
        return load(tx)!;
      });
    },

    /** Onde o dia é feito (decisões 95 e 96). Trocar os exercícios fica com quem chama. */
    setWorkoutEnvironment(workoutId: string, environmentId: string | null): void {
      write(ctx, (tx) => {
        const workout = requireWorkout(tx, workoutId);
        if (workout.environmentId === environmentId) return;
        upsertRow(tx, ctx, 'workouts', { ...workout, environmentId, updatedAt: ctx.now() });
      });
    },

    /**
     * Troca o ambiente do dia e aplica o que a pessoa confirmou, numa gravação (decisão 95):
     * `changes` vem na ordem dos exercícios do dia. O que fica recebe a prescrição ajustada ao
     * lugar; o que troca vira o substituto, destravado; o que sai é removido. Se a lista não bate
     * com o dia (ele mudou enquanto a tela estava aberta), nada é gravado.
     */
    changeWorkoutEnvironment(
      workoutId: string,
      environmentId: string,
      changes: readonly DayChange[],
    ): void {
      write(ctx, (tx) => {
        const workout = requireWorkout(tx, workoutId);
        const rows = exercisesOf(tx, workoutId);
        if (
          rows.length !== changes.length ||
          rows.some((row, i) => row.exerciseId !== changes[i]!.fromExerciseId)
        ) {
          throw new PlanError('invalid', 'o treino mudou; revise de novo');
        }
        const now = ctx.now();
        if (workout.environmentId !== environmentId) {
          upsertRow(tx, ctx, 'workouts', { ...workout, environmentId, updatedAt: now });
        }
        const remaining: WorkoutExercise[] = [];
        rows.forEach((row, i) => {
          const change = changes[i]!;
          if (change.kind === 'removed') {
            deleteRow(tx, ctx, 'workout_exercises', row);
            return;
          }
          checkPrescription(change.prescription);
          const next: WorkoutExercise = {
            ...row,
            exerciseId: change.exerciseId,
            ...prescriptionColumns(change.prescription),
            isLocked: change.kind === 'replaced' ? false : row.isLocked,
            updatedAt: now,
          };
          const same = (Object.keys(next) as (keyof WorkoutExercise)[]).every(
            (k) => k === 'updatedAt' || next[k] === row[k],
          );
          if (!same) upsertRow(tx, ctx, 'workout_exercises', next);
          remaining.push(same ? row : next);
        });
        settle(tx, workoutId, remaining);
      });
    },

    /** Acrescenta no fim do dia. */
    addExercise(
      workoutId: string,
      exerciseId: string,
      prescription: Prescription,
    ): WorkoutExercise {
      return write(ctx, (tx) => {
        requireWorkout(tx, workoutId);
        const current = exercisesOf(tx, workoutId);
        const row = insertExercise(tx, workoutId, { exerciseId, prescription }, current.length);
        settle(tx, workoutId, [...current, row]);
        return row;
      });
    },

    /** Séries, faixas, carga, descanso, controles e notas, só neste treino (CTL-07). */
    updateExercise(id: string, edit: ExerciseEdit): WorkoutExercise {
      return write(ctx, (tx) => {
        const existing = requireExercise(tx, id);
        if (edit.prescription) checkPrescription(edit.prescription);
        const row: WorkoutExercise = {
          ...existing,
          ...(edit.prescription ? prescriptionColumns(edit.prescription) : {}),
          ...(edit.notes !== undefined ? { notes: notes.parse(edit.notes?.trim() || null) } : {}),
          updatedAt: ctx.now(),
        };
        upsertRow(tx, ctx, 'workout_exercises', row);
        settle(tx, existing.workoutId, exercisesOf(tx, existing.workoutId));
        return row;
      });
    },

    setLocked(id: string, isLocked: boolean): void {
      write(ctx, (tx) => {
        const existing = requireExercise(tx, id);
        if (existing.isLocked === isLocked) return;
        upsertRow(tx, ctx, 'workout_exercises', { ...existing, isLocked, updatedAt: ctx.now() });
      });
    },

    /** Troca o exercício no mesmo lugar ("Trocar exercício", adaptação). A trava sai. */
    replaceExercise(id: string, exerciseId: string, prescription: Prescription): WorkoutExercise {
      return write(ctx, (tx) => {
        const existing = requireExercise(tx, id);
        checkPrescription(prescription);
        const row: WorkoutExercise = {
          ...existing,
          exerciseId,
          ...prescriptionColumns(prescription),
          isLocked: false,
          updatedAt: ctx.now(),
        };
        upsertRow(tx, ctx, 'workout_exercises', row);
        settle(tx, existing.workoutId, exercisesOf(tx, existing.workoutId));
        return row;
      });
    },

    /**
     * Remove na hora e devolve a linha, para "Desfazer" (decisão 87). As posições dos seguintes
     * sobem uma.
     */
    removeExercise(id: string): WorkoutExercise {
      return write(ctx, (tx) => {
        const existing = requireExercise(tx, id);
        deleteRow(tx, ctx, 'workout_exercises', existing);
        settle(tx, existing.workoutId, exercisesOf(tx, existing.workoutId));
        return existing;
      });
    },

    /** "Desfazer": recria com os mesmos valores, na mesma posição, com um novo id (decisão 87). */
    restoreExercise(removed: WorkoutExercise): WorkoutExercise {
      return write(ctx, (tx) => {
        requireWorkout(tx, removed.workoutId);
        const current = exercisesOf(tx, removed.workoutId);
        const position = Math.min(removed.position, current.length);
        const row = insertExercise(
          tx,
          removed.workoutId,
          {
            exerciseId: removed.exerciseId,
            prescription: rowPrescription(removed, false),
            notes: removed.notes,
            isLocked: removed.isLocked,
          },
          position,
        );
        const ordered = [...current];
        ordered.splice(position, 0, row);
        settle(tx, removed.workoutId, ordered);
        return row;
      });
    },

    /** A cópia entra logo abaixo, destravada (decisão 89). */
    duplicateExercise(id: string): WorkoutExercise {
      return write(ctx, (tx) => {
        const existing = requireExercise(tx, id);
        const current = exercisesOf(tx, existing.workoutId);
        const index = current.findIndex((r) => r.id === id);
        const row = insertExercise(
          tx,
          existing.workoutId,
          {
            exerciseId: existing.exerciseId,
            prescription: rowPrescription(existing, false),
            notes: existing.notes,
          },
          index + 1,
        );
        const ordered = [...current];
        ordered.splice(index + 1, 0, row);
        settle(tx, existing.workoutId, ordered);
        return row;
      });
    },

    /** "Subir" e "Descer" (decisão 88). No começo ou no fim, nada muda. */
    moveExercise(id: string, direction: 'up' | 'down'): void {
      write(ctx, (tx) => {
        const existing = requireExercise(tx, id);
        const ordered = exercisesOf(tx, existing.workoutId);
        const from = ordered.findIndex((r) => r.id === id);
        const to = direction === 'up' ? from - 1 : from + 1;
        if (to < 0 || to >= ordered.length) return;
        [ordered[from], ordered[to]] = [ordered[to]!, ordered[from]!];
        settle(tx, existing.workoutId, ordered);
      });
    },
  };
}
