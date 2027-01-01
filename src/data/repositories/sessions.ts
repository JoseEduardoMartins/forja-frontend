import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';

import { workoutControlsSchema, type WorkoutControls } from '@/domain/controls/schema';
import type { LoadMode, Prescription } from '@/domain/types';
import { validateSet, type SetValues } from '@/domain/tracking/set-validation';
import {
  environmentSnapshot,
  fromSnapshot,
  skippedOf,
  toSnapshot,
  type SessionOrigin,
  type SessionPrescription,
} from '@/domain/tracking/snapshot';
import type { DayChange } from '@/domain/workout/environment-change';

import { write, type LocalContext, type Tx } from '../local/context';
import {
  environmentEquipment,
  exercises,
  sessionExercises,
  sessionSets,
  trainingEnvironments,
  workoutExercises,
  workouts,
  workoutSessions,
} from '../local/schema';
import { upsertRow } from '../sync/outbox';

/** Lê dentro ou fora de uma gravação. */
type Reader = Pick<Tx, 'select'>;

export type WorkoutSession = typeof workoutSessions.$inferSelect;
export type SessionExerciseRow = typeof sessionExercises.$inferSelect;
export type SessionSet = typeof sessionSets.$inferSelect;
export type Effort = 'easy' | 'right' | 'hard';

export type SessionExercise = SessionExerciseRow & {
  prescription: SessionPrescription;
  /** Pulado na sessão: sai da vez e não vai para o plano (EXE-14, decisão 118). */
  skipped: boolean;
  /** Séries da sessão, na ordem em que foram feitas; aquecimento incluído (decisão 117). */
  sets: SessionSet[];
};
export type SessionView = WorkoutSession & { exercises: SessionExercise[] };

export class SessionError extends Error {
  constructor(
    readonly code: 'not_found' | 'invalid' | 'in_progress' | 'finished',
    message: string,
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

/** Os limites das colunas no Postgres. */
const LIMITS = { position: 100, setNumber: 50 } as const;

/** O exercício que entra na sessão: de onde veio, o que é e a prescrição desta sessão. */
export type SessionExerciseInput = {
  exerciseId: string;
  prescription: WorkoutControls;
  isUnilateral: boolean;
};

export const controlsOfRow = (row: typeof workoutExercises.$inferSelect): WorkoutControls => ({
  sets: row.sets,
  restSeconds: row.restS,
  tracksReps: row.tracksReps,
  tracksTime: row.tracksTime,
  tracksLoad: row.tracksLoad,
  loadMode: row.loadMode as LoadMode | null,
  repsMin: row.repsMin,
  repsMax: row.repsMax,
  durationMinS: row.durationMinS,
  durationMaxS: row.durationMaxS,
  targetLoadKg: row.targetLoadKg,
});

const controlsOfPrescription = (p: Prescription): WorkoutControls => ({
  sets: p.sets,
  restSeconds: p.restSeconds,
  tracksReps: p.reps !== null,
  tracksTime: p.seconds !== null,
  tracksLoad: p.loadMode !== null,
  loadMode: p.loadMode,
  repsMin: p.reps?.min ?? null,
  repsMax: p.reps?.max ?? null,
  durationMinS: p.seconds?.min ?? null,
  durationMaxS: p.seconds?.max ?? null,
  targetLoadKg: p.loadMode === null ? null : p.loadKg,
});

const sameTracking = (a: WorkoutControls, b: WorkoutControls) =>
  a.tracksReps === b.tracksReps && a.tracksTime === b.tracksTime && a.tracksLoad === b.tracksLoad;

/**
 * Sessões no aparelho (Fase 7). Cada série é gravada na hora (EXE-02); a sessão copia nome,
 * prescrição e ambiente ao iniciar, então editar o treino depois não muda o passado (EXE-03,
 * EXE-10); só uma sessão em andamento por aparelho (EXE-05).
 */
export function createSessionsRepository(ctx: LocalContext) {
  const { db } = ctx;
  const mySessions = and(eq(workoutSessions.userId, ctx.userId), isNull(workoutSessions.deletedAt));

  function requireSession(tx: Tx, id: string): WorkoutSession {
    const row = tx
      .select()
      .from(workoutSessions)
      .where(and(mySessions, eq(workoutSessions.id, id)))
      .get();
    if (!row) throw new SessionError('not_found', 'sessão não encontrada');
    return row;
  }

  function requireOpen(tx: Tx, id: string): WorkoutSession {
    const session = requireSession(tx, id);
    if (session.status !== 'in_progress') {
      throw new SessionError('finished', 'esta sessão já terminou');
    }
    return session;
  }

  function requireExercise(tx: Tx, id: string) {
    const row = tx
      .select()
      .from(sessionExercises)
      .where(
        and(
          eq(sessionExercises.userId, ctx.userId),
          eq(sessionExercises.id, id),
          isNull(sessionExercises.deletedAt),
        ),
      )
      .get();
    if (!row) throw new SessionError('not_found', 'exercício da sessão não encontrado');
    return {
      row,
      session: requireOpen(tx, row.sessionId),
      prescription: fromSnapshot(row.prescriptionSnapshot),
    };
  }

  function setsOf(tx: Reader, sessionExerciseIds: string[]): SessionSet[] {
    if (sessionExerciseIds.length === 0) return [];
    return tx
      .select()
      .from(sessionSets)
      .where(
        and(
          eq(sessionSets.userId, ctx.userId),
          inArray(sessionSets.sessionExerciseId, sessionExerciseIds),
          isNull(sessionSets.deletedAt),
        ),
      )
      .orderBy(asc(sessionSets.setNumber), asc(sessionSets.completedAt), asc(sessionSets.id))
      .all();
  }

  function view(tx: Reader, session: WorkoutSession): SessionView {
    const rows = tx
      .select()
      .from(sessionExercises)
      .where(
        and(
          eq(sessionExercises.userId, ctx.userId),
          eq(sessionExercises.sessionId, session.id),
          isNull(sessionExercises.deletedAt),
        ),
      )
      .orderBy(asc(sessionExercises.position), asc(sessionExercises.id))
      .all();
    const sets = setsOf(
      tx,
      rows.map((r) => r.id),
    );
    return {
      ...session,
      exercises: rows.map((row) => ({
        ...row,
        prescription: fromSnapshot(row.prescriptionSnapshot),
        skipped: skippedOf(row.prescriptionSnapshot),
        sets: sets.filter((s) => s.sessionExerciseId === row.id),
      })),
    };
  }

  function exerciseName(tx: Tx, exerciseId: string): string {
    const row = tx
      .select({ name: exercises.name })
      .from(exercises)
      .where(eq(exercises.id, exerciseId))
      .get();
    if (!row) throw new SessionError('invalid', 'exercício desconhecido');
    return row.name;
  }

  function insertExercise(
    tx: Tx,
    sessionId: string,
    fields: SessionExerciseInput & { origin: SessionOrigin; workoutExerciseId: string | null },
    position: number,
  ): SessionExerciseRow {
    if (position > LIMITS.position) {
      throw new SessionError('invalid', 'a sessão chegou ao limite de exercícios');
    }
    const prescription = workoutControlsSchema.parse(fields.prescription);
    const now = ctx.now();
    const row: SessionExerciseRow = {
      id: ctx.newId(),
      userId: ctx.userId,
      sessionId,
      exerciseId: fields.exerciseId,
      workoutExerciseId: fields.workoutExerciseId,
      exerciseNameSnapshot: exerciseName(tx, fields.exerciseId),
      position,
      prescriptionSnapshot: toSnapshot({
        ...prescription,
        isUnilateral: fields.isUnilateral,
        origin: fields.origin,
      }),
      effort: null,
      hadPain: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    upsertRow(tx, ctx, 'session_exercises', row);
    return row;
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

  function environmentCopy(tx: Tx, environmentId: string | null) {
    if (!environmentId) return { environmentId: null, environmentSnapshot: null };
    const environment = tx
      .select()
      .from(trainingEnvironments)
      .where(
        and(
          eq(trainingEnvironments.userId, ctx.userId),
          eq(trainingEnvironments.id, environmentId),
          isNull(trainingEnvironments.deletedAt),
        ),
      )
      .get();
    if (!environment) throw new SessionError('invalid', 'ambiente não encontrado');
    const equipment = tx
      .select()
      .from(environmentEquipment)
      .where(
        and(
          eq(environmentEquipment.userId, ctx.userId),
          eq(environmentEquipment.environmentId, environmentId),
          isNull(environmentEquipment.deletedAt),
        ),
      )
      .orderBy(asc(environmentEquipment.equipmentId))
      .all();
    return {
      environmentId,
      environmentSnapshot: environmentSnapshot(environment.name, equipment),
    };
  }

  function close(sessionId: string, status: 'completed' | 'abandoned') {
    write(ctx, (tx) => {
      const session = requireOpen(tx, sessionId);
      const now = ctx.now();
      upsertRow(tx, ctx, 'workout_sessions', {
        ...session,
        status,
        finishedAt: now,
        updatedAt: now,
      });
    });
  }

  return {
    /** Sessões em andamento neste aparelho; duas só depois de sincronizar (EXE-16). */
    inProgress(): WorkoutSession[] {
      return db
        .select()
        .from(workoutSessions)
        .where(and(mySessions, eq(workoutSessions.status, 'in_progress')))
        .orderBy(asc(workoutSessions.startedAt), asc(workoutSessions.id))
        .all();
    },

    get(id: string): SessionView | null {
      const session = db
        .select()
        .from(workoutSessions)
        .where(and(mySessions, eq(workoutSessions.id, id)))
        .get();
      return session ? view(db, session) : null;
    },

    /**
     * Começa um dia do plano (decisão 110). Sem `changes`, no ambiente do dia, com a prescrição do
     * plano. Com `changes` ("Treinar em outro lugar hoje", EXE-06), no ambiente dado: o que fica e
     * o que troca entram com a prescrição da adaptação, marcados como adaptados; o que sai não
     * entra. O plano não muda. Com uma sessão em andamento, recusa (EXE-05).
     */
    start(input: {
      workoutId: string;
      environmentId?: string | null;
      changes?: readonly DayChange[];
    }): SessionView {
      return write(ctx, (tx) => {
        const open = tx
          .select({ id: workoutSessions.id })
          .from(workoutSessions)
          .where(and(mySessions, eq(workoutSessions.status, 'in_progress')))
          .get();
        if (open) throw new SessionError('in_progress', 'já há uma sessão em andamento');
        const workout = tx
          .select()
          .from(workouts)
          .where(
            and(
              eq(workouts.userId, ctx.userId),
              eq(workouts.id, input.workoutId),
              isNull(workouts.deletedAt),
            ),
          )
          .get();
        if (!workout) throw new SessionError('not_found', 'treino não encontrado');
        const rows = tx
          .select()
          .from(workoutExercises)
          .where(
            and(
              eq(workoutExercises.userId, ctx.userId),
              eq(workoutExercises.workoutId, workout.id),
              isNull(workoutExercises.deletedAt),
            ),
          )
          .orderBy(asc(workoutExercises.position), asc(workoutExercises.id))
          .all();
        const { changes } = input;
        if (
          changes &&
          (changes.length !== rows.length ||
            rows.some((row, i) => row.exerciseId !== changes[i]!.fromExerciseId))
        ) {
          throw new SessionError('invalid', 'o treino mudou; revise de novo');
        }
        const now = ctx.now();
        const session: WorkoutSession = {
          id: ctx.newId(),
          userId: ctx.userId,
          workoutId: workout.id,
          ...environmentCopy(
            tx,
            input.environmentId === undefined ? workout.environmentId : input.environmentId,
          ),
          workoutNameSnapshot: workout.name,
          status: 'in_progress',
          startedAt: now,
          finishedAt: null,
          notes: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        upsertRow(tx, ctx, 'workout_sessions', session);
        const flags = unilateral(tx, [
          ...rows.map((r) => r.exerciseId),
          ...(changes ?? []).flatMap((c) => (c.exerciseId ? [c.exerciseId] : [])),
        ]);
        let position = 0;
        rows.forEach((row, i) => {
          const change = changes?.[i];
          if (change?.kind === 'removed') return;
          const exerciseId = change ? change.exerciseId : row.exerciseId;
          insertExercise(
            tx,
            session.id,
            {
              exerciseId,
              workoutExerciseId: row.id,
              prescription: change
                ? controlsOfPrescription(change.prescription)
                : controlsOfRow(row),
              isUnilateral: flags.get(exerciseId) ?? false,
              origin: change ? 'adapted' : 'plan',
            },
            position++,
          );
        });
        return view(tx, session);
      });
    },

    /**
     * Grava a série na hora (EXE-02), conferida contra a cópia da prescrição (CTL-11). `setNumber`
     * vem da tela: repetir o mesmo número (toque duplo, EXE-13) devolve a série já gravada.
     */
    recordSet(
      sessionExerciseId: string,
      setNumber: number,
      values: SetValues,
      options: { warmup?: boolean } = {},
    ): SessionSet {
      return write(ctx, (tx) => {
        const { prescription } = requireExercise(tx, sessionExerciseId);
        if (!Number.isInteger(setNumber) || setNumber < 1 || setNumber > LIMITS.setNumber) {
          throw new SessionError('invalid', 'número de série fora do limite');
        }
        const existing = setsOf(tx, [sessionExerciseId]).find((s) => s.setNumber === setNumber);
        if (existing) return existing;
        const issue = validateSet(prescription, values)[0];
        if (issue) throw new SessionError('invalid', issue.message);
        const now = ctx.now();
        const row: SessionSet = {
          id: ctx.newId(),
          userId: ctx.userId,
          sessionExerciseId,
          setNumber,
          isWarmup: options.warmup ?? false,
          reps: values.reps,
          durationS: values.durationS,
          loadKg: values.loadKg,
          completedAt: now,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        upsertRow(tx, ctx, 'session_sets', row);
        return row;
      });
    },

    /** Corrige uma série já feita, durante a sessão (EXE-14). */
    editSet(setId: string, values: SetValues): SessionSet {
      return write(ctx, (tx) => {
        const set = tx
          .select()
          .from(sessionSets)
          .where(
            and(
              eq(sessionSets.userId, ctx.userId),
              eq(sessionSets.id, setId),
              isNull(sessionSets.deletedAt),
            ),
          )
          .get();
        if (!set) throw new SessionError('not_found', 'série não encontrada');
        const { prescription } = requireExercise(tx, set.sessionExerciseId);
        const issue = validateSet(prescription, values)[0];
        if (issue) throw new SessionError('invalid', issue.message);
        const row: SessionSet = { ...set, ...values, updatedAt: ctx.now() };
        upsertRow(tx, ctx, 'session_sets', row);
        return row;
      });
    },

    /** Leve, Ideal ou Pesado e "Senti dor", opcionais e mutáveis na sessão (decisão 116). */
    setEffort(sessionExerciseId: string, effort: Effort | null, hadPain: boolean): void {
      write(ctx, (tx) => {
        const { row } = requireExercise(tx, sessionExerciseId);
        if (row.effort === effort && row.hadPain === hadPain) return;
        upsertRow(tx, ctx, 'session_exercises', { ...row, effort, hadPain, updatedAt: ctx.now() });
      });
    },

    /**
     * Muda séries, faixas, carga ou descanso só nesta sessão (decisão 118). Ligar ou desligar
     * controles não: as séries feitas foram conferidas contra eles.
     */
    updatePrescription(sessionExerciseId: string, controls: WorkoutControls): void {
      write(ctx, (tx) => {
        const { row, prescription } = requireExercise(tx, sessionExerciseId);
        const next = workoutControlsSchema.safeParse(controls);
        if (!next.success || !sameTracking(prescription, next.data)) {
          throw new SessionError('invalid', 'prescrição inválida para esta sessão');
        }
        upsertRow(tx, ctx, 'session_exercises', {
          ...row,
          prescriptionSnapshot: toSnapshot(
            { ...prescription, ...next.data },
            skippedOf(row.prescriptionSnapshot),
          ),
          updatedAt: ctx.now(),
        });
      });
    },

    /**
     * Pula o exercício, ou volta a ele (EXE-14). As séries já feitas ficam; pulado, ele sai da vez
     * e não vai para o plano ao concluir (decisão 118).
     */
    skipExercise(sessionExerciseId: string, skipped: boolean): void {
      write(ctx, (tx) => {
        const { row, prescription } = requireExercise(tx, sessionExerciseId);
        if (skippedOf(row.prescriptionSnapshot) === skipped) return;
        upsertRow(tx, ctx, 'session_exercises', {
          ...row,
          prescriptionSnapshot: toSnapshot(prescription, skipped),
          updatedAt: ctx.now(),
        });
      });
    },

    /** Troca um exercício ainda sem série feita (decisão 119). */
    swapExercise(sessionExerciseId: string, input: SessionExerciseInput): void {
      write(ctx, (tx) => {
        const { row } = requireExercise(tx, sessionExerciseId);
        if (setsOf(tx, [row.id]).length > 0) {
          throw new SessionError('invalid', 'exercício com série feita não pode ser trocado');
        }
        const prescription = workoutControlsSchema.parse(input.prescription);
        upsertRow(tx, ctx, 'session_exercises', {
          ...row,
          exerciseId: input.exerciseId,
          exerciseNameSnapshot: exerciseName(tx, input.exerciseId),
          prescriptionSnapshot: toSnapshot({
            ...prescription,
            isUnilateral: input.isUnilateral,
            origin: 'swapped',
          }),
          effort: null,
          hadPain: false,
          updatedAt: ctx.now(),
        });
      });
    },

    /** Acrescenta no fim da sessão, sem ligação com o plano (EXE-14). */
    addExercise(sessionId: string, input: SessionExerciseInput): SessionExerciseRow {
      return write(ctx, (tx) => {
        requireOpen(tx, sessionId);
        const last = tx
          .select({ position: sessionExercises.position })
          .from(sessionExercises)
          .where(
            and(
              eq(sessionExercises.userId, ctx.userId),
              eq(sessionExercises.sessionId, sessionId),
              isNull(sessionExercises.deletedAt),
            ),
          )
          .orderBy(desc(sessionExercises.position))
          .get();
        return insertExercise(
          tx,
          sessionId,
          { ...input, origin: 'added', workoutExerciseId: null },
          last ? last.position + 1 : 0,
        );
      });
    },

    /** Conclui. Sessão finalizada nunca volta para "em andamento" (SIN-09). */
    finish(sessionId: string): void {
      close(sessionId, 'completed');
    },

    /** Descarta: fica como abandonada, com as séries (decisão 111). */
    abandon(sessionId: string): void {
      close(sessionId, 'abandoned');
    },

    /** O treino da última sessão concluída, para o próximo treino (decisão 109). */
    lastCompletedWorkoutId(): string | null {
      return (
        db
          .select({ workoutId: workoutSessions.workoutId })
          .from(workoutSessions)
          .where(and(mySessions, eq(workoutSessions.status, 'completed')))
          .orderBy(desc(workoutSessions.finishedAt), desc(workoutSessions.id))
          .get()?.workoutId ?? null
      );
    },

    /**
     * A última série (sem aquecimento) do exercício na sessão concluída mais recente, com os
     * controles daquela sessão, para preencher os campos (decisão 112).
     */
    previousSet(exerciseId: string): { controls: SessionPrescription; values: SetValues } | null {
      const row = db
        .select({ set: sessionSets, snapshot: sessionExercises.prescriptionSnapshot })
        .from(sessionSets)
        .innerJoin(sessionExercises, eq(sessionExercises.id, sessionSets.sessionExerciseId))
        .innerJoin(workoutSessions, eq(workoutSessions.id, sessionExercises.sessionId))
        .where(
          and(
            eq(sessionSets.userId, ctx.userId),
            eq(sessionExercises.exerciseId, exerciseId),
            eq(workoutSessions.status, 'completed'),
            eq(sessionSets.isWarmup, false),
            isNull(sessionSets.deletedAt),
            isNull(sessionExercises.deletedAt),
            isNull(workoutSessions.deletedAt),
          ),
        )
        .orderBy(
          desc(workoutSessions.finishedAt),
          desc(sessionSets.setNumber),
          desc(sessionSets.completedAt),
        )
        .get();
      if (!row) return null;
      return {
        controls: fromSnapshot(row.snapshot),
        values: { reps: row.set.reps, durationS: row.set.durationS, loadKg: row.set.loadKg },
      };
    },
  };
}
