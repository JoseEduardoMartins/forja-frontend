import { and, desc, eq, isNull } from 'drizzle-orm';

import { loadSource } from '@/domain/environment/loads';
import { ageOn } from '@/domain/profile/age';
import {
  adjustOptions,
  adjustSuggestion,
  suggestionFit,
  type AdjustOptions,
} from '@/domain/progression/adjust';
import { applySuggestion } from '@/domain/progression/apply';
import { progressionConfig } from '@/domain/progression/config';
import { suggestProgression } from '@/domain/progression/suggest';
import type {
  ProgressionAction,
  ProgressionSuggestion,
  ProgressionVariable,
  ReasonCode,
  RecentSession,
} from '@/domain/progression/types';
import { fromSnapshot, prescriptionOf } from '@/domain/tracking/snapshot';
import { localDate } from '@/domain/time/dates';
import type {
  Catalog,
  Environment,
  Exercise,
  ExperienceLevel,
  Goal,
  Prescription,
} from '@/domain/types';

import { write, writeTogether, type LocalContext, type Tx } from '../local/context';
import {
  progressionSuggestions,
  sessionExercises,
  sessionSets,
  workoutSessions,
} from '../local/schema';
import { upsertRow } from '../sync/outbox';
import { createCatalogRepository } from './catalog';
import { createEnvironmentsRepository } from './environments';
import { createExercisePreferencesRepository } from './exercise-preferences';
import { environmentOf } from './generation-input';
import { createLimitationsRepository } from './limitations';
import { createPlansRepository, rowPrescription, type PlanWorkout } from './plans';
import { createPreferencesRepository, createProfileRepository } from './profile';
import type { SessionView } from './sessions';

type Reader = Pick<Tx, 'select'>;
type SuggestionRow = typeof progressionSuggestions.$inferSelect;

/** Uma sugestão gravada, com o que a tela precisa para mostrá-la. */
export type StoredSuggestion = {
  id: string;
  sessionId: string;
  sessionExerciseId: string;
  workoutExerciseId: string;
  /** O exercício feito na sessão que gerou a sugestão. */
  exerciseId: string;
  /** O nome copiado na sessão (EXE-09). */
  exerciseName: string;
  action: ProgressionAction;
  variable: ProgressionVariable | null;
  currentValue: number | null;
  suggestedValue: number | null;
  suggestedExerciseId: string | null;
  reasonCode: ReasonCode;
  /** Motivo e o que fazer, como foram mostrados ao criar (PRO-41). */
  message: string;
  status: 'pending' | 'accepted' | 'dismissed';
  createdAt: string;
};

export class SuggestionError extends Error {
  constructor(
    readonly code: 'not_found' | 'not_pending' | 'stale' | 'invalid',
    message: string,
  ) {
    super(message);
    this.name = 'SuggestionError';
  }
}

/** O que a tela diz quando o treino mudou desde a sugestão (decisão 133). */
export const STALE_MESSAGE = 'O treino mudou desde esta sugestão';

/** O que muda algo no treino aparece em Hoje; "manter" só no resumo (decisão 130). */
const SHOWN_IN_TODAY: readonly ProgressionAction[] = [
  'increase',
  'decrease',
  'harder_variation',
  'easier_variation',
  'swap',
];

const toSuggestion = (row: SuggestionRow): ProgressionSuggestion => ({
  action: row.action as ProgressionAction,
  variable: row.variable as ProgressionVariable | null,
  currentValue: row.currentValue,
  suggestedValue: row.suggestedValue,
  suggestedExerciseId: row.suggestedExerciseId,
  reasonCode: row.reasonCode as ReasonCode,
  goal: null,
  message: row.message,
  algorithmVersion: row.algorithmVersion,
});

/**
 * Sugestões de progressão no aparelho (Fase 8). Nascem ao concluir a sessão (decisão 128) e só
 * mudam o treino com Aceitar ou Ajustar valor, numa transação junto com a situação (decisão 132).
 */
export function createSuggestionsRepository(ctx: LocalContext) {
  const mine = and(
    eq(progressionSuggestions.userId, ctx.userId),
    isNull(progressionSuggestions.deletedAt),
  );

  function select(db: Reader) {
    return db
      .select({
        row: progressionSuggestions,
        sessionId: sessionExercises.sessionId,
        exerciseId: sessionExercises.exerciseId,
        exerciseName: sessionExercises.exerciseNameSnapshot,
      })
      .from(progressionSuggestions)
      .innerJoin(
        sessionExercises,
        eq(sessionExercises.id, progressionSuggestions.sessionExerciseId),
      );
  }

  const view = (r: {
    row: SuggestionRow;
    sessionId: string;
    exerciseId: string;
    exerciseName: string;
  }): StoredSuggestion => ({
    id: r.row.id,
    sessionId: r.sessionId,
    sessionExerciseId: r.row.sessionExerciseId,
    workoutExerciseId: r.row.workoutExerciseId,
    exerciseId: r.exerciseId,
    exerciseName: r.exerciseName,
    action: r.row.action as ProgressionAction,
    variable: r.row.variable as ProgressionVariable | null,
    currentValue: r.row.currentValue,
    suggestedValue: r.row.suggestedValue,
    suggestedExerciseId: r.row.suggestedExerciseId,
    reasonCode: r.row.reasonCode as ReasonCode,
    message: r.row.message,
    status: r.row.status as StoredSuggestion['status'],
    createdAt: r.row.createdAt,
  });

  function requireRow(db: Reader, id: string) {
    const found = select(db)
      .where(and(mine, eq(progressionSuggestions.id, id)))
      .get();
    if (!found) throw new SuggestionError('not_found', 'sugestão não encontrada');
    return found;
  }

  /** O treino, o ambiente e o catálogo em que a sugestão vale agora. */
  function planContext(inner: LocalContext, workoutExerciseId: string) {
    const active = createPlansRepository(inner).active();
    const workout: PlanWorkout | undefined = active?.workouts.find((w) =>
      w.exercises.some((e) => e.id === workoutExerciseId),
    );
    const row = workout?.exercises.find((e) => e.id === workoutExerciseId) ?? null;
    const catalogRepo = createCatalogRepository(inner.db);
    const catalog = catalogRepo.domainCatalog({ ownerId: inner.userId });
    const everything = catalogRepo.domainCatalog({ ownerId: inner.userId, includeInactive: true });
    const exercise = row ? everything.exercises.find((e) => e.id === row.exerciseId) : undefined;
    const environment = workout ? workoutEnvironment(inner, workout) : null;
    const item =
      row && exercise
        ? { exerciseId: row.exerciseId, prescription: rowPrescription(row, exercise.isUnilateral) }
        : null;
    return { row, item, exercise, catalog, environment };
  }

  function setStatus(
    tx: Tx,
    row: SuggestionRow,
    status: StoredSuggestion['status'],
    value?: number,
  ) {
    upsertRow(tx, ctx, 'progression_suggestions', {
      ...row,
      status,
      ...(value !== undefined ? { suggestedValue: value } : {}),
      updatedAt: ctx.now(),
    });
  }

  return {
    /** As pendentes que mudam algo no treino, da mais recente para a mais antiga (Hoje). */
    pending(): StoredSuggestion[] {
      return select(ctx.db)
        .where(and(mine, eq(progressionSuggestions.status, 'pending')))
        .orderBy(desc(progressionSuggestions.createdAt), desc(progressionSuggestions.id))
        .all()
        .filter((r) => SHOWN_IN_TODAY.includes(r.row.action as ProgressionAction))
        .map(view);
    },

    /** Todas as sugestões de uma sessão, na ordem dos exercícios (resumo, decisão 130). */
    forSession(sessionId: string): StoredSuggestion[] {
      return select(ctx.db)
        .where(and(mine, eq(sessionExercises.sessionId, sessionId)))
        .orderBy(sessionExercises.position, sessionExercises.id)
        .all()
        .map(view);
    },

    /** Os valores aceitos em "Ajustar valor", no ambiente do treino (decisão 134). */
    adjustOptions(id: string): AdjustOptions | null {
      const found = requireRow(ctx.db, id);
      const { exercise, catalog, environment } = planContext(ctx, found.row.workoutExerciseId);
      const source = exercise && environment ? loadSource(exercise, environment, catalog) : null;
      return adjustOptions(toSuggestion(found.row), source);
    },

    /**
     * Aceita, ou aceita com outro valor ("Ajustar valor"). Grava o treino e a situação juntos; aceitar
     * de novo não muda nada (decisão 132, PRO-30). Treino que mudou desde a sugestão: recusa e a
     * marca como ignorada (decisão 133).
     */
    accept(id: string, value?: number): 'accepted' | 'already_applied' {
      let refusal: SuggestionError | null = null;
      const result = writeTogether(ctx, (inner) =>
        write(inner, (tx) => {
          const found = requireRow(tx, id);
          if (found.row.status === 'accepted') return 'already_applied' as const;
          if (found.row.status !== 'pending') {
            throw new SuggestionError('not_pending', 'esta sugestão já foi ignorada');
          }
          if (found.row.action === 'swap') {
            throw new SuggestionError('invalid', 'a troca por dor é feita em Meu treino');
          }
          const plan = planContext(inner, found.row.workoutExerciseId);
          let suggestion = toSuggestion(found.row);
          if (value !== undefined) {
            const source =
              plan.exercise && plan.environment
                ? loadSource(plan.exercise, plan.environment, plan.catalog)
                : null;
            const options = adjustOptions(suggestion, source);
            if (!options) throw new SuggestionError('invalid', 'esta sugestão não tem ajuste');
            const adjusted = adjustSuggestion(suggestion, value, options);
            if (typeof adjusted === 'string') throw new SuggestionError('invalid', adjusted);
            suggestion = adjusted;
          }
          const fit = suggestionFit(suggestion, found.exerciseId, plan.item);
          if (fit === 'stale') {
            setStatus(tx, found.row, 'dismissed');
            refusal = new SuggestionError('stale', STALE_MESSAGE);
            return null;
          }
          if (fit === 'applies') {
            const profile = profileContext(inner);
            if (!profile) throw new SuggestionError('invalid', 'complete seu perfil antes');
            const next = applySuggestion(plan.item!, suggestion, plan.catalog, profile);
            const plans = createPlansRepository(inner);
            if (next.exerciseId !== plan.item!.exerciseId) {
              plans.replaceExercise(plan.row!.id, next.exerciseId, next.prescription);
            } else if (next.prescription !== plan.item!.prescription) {
              plans.updateExercise(plan.row!.id, { prescription: next.prescription });
            }
          }
          setStatus(tx, found.row, 'accepted', value);
          return fit === 'applies' ? ('accepted' as const) : ('already_applied' as const);
        }),
      );
      if (refusal) throw refusal;
      return result!;
    },

    /**
     * A troca por dor (decisão 135): troca o exercício em Meu treino e marca a sugestão como aceita,
     * numa transação só.
     */
    acceptSwap(id: string, exerciseId: string, prescription: Prescription): void {
      writeTogether(ctx, (inner) =>
        write(inner, (tx) => {
          const found = requireRow(tx, id);
          if (found.row.action !== 'swap' || found.row.status !== 'pending') {
            throw new SuggestionError('not_pending', 'esta sugestão não está pendente');
          }
          createPlansRepository(inner).replaceExercise(
            found.row.workoutExerciseId,
            exerciseId,
            prescription,
          );
          setStatus(tx, found.row, 'accepted');
        }),
      );
    },

    /** Ignorar: o treino não muda (PRO-29). Ignorar de novo não faz nada. */
    dismiss(id: string): void {
      write(ctx, (tx) => {
        const found = requireRow(tx, id);
        if (found.row.status !== 'pending') return;
        setStatus(tx, found.row, 'dismissed');
      });
    },
  };
}

/** O ambiente do treino; dia sem ambiente usa o padrão (decisão 96). */
function workoutEnvironment(inner: LocalContext, workout: PlanWorkout): Environment | null {
  const environments = createEnvironmentsRepository(inner);
  const env =
    (workout.environmentId ? environments.get(workout.environmentId) : null) ??
    environments.getDefault();
  return env ? environmentOf(inner, env).environment : null;
}

/** Objetivo, nível e idade, para a faixa inicial de uma variação aceita. */
function profileContext(inner: LocalContext) {
  const profile = createProfileRepository(inner).get();
  const preferences = createPreferencesRepository(inner).get();
  if (!profile?.birthDate || !profile.experienceLevel || !preferences) return null;
  return {
    goal: preferences.goal as Goal,
    level: profile.experienceLevel as ExperienceLevel,
    age: ageOn(profile.birthDate, localDate(inner.now())),
  };
}

/**
 * As últimas sessões concluídas do exercício, com a prescrição e as séries de cada uma. Descartadas
 * não entram (decisão 129). Bastam as mais recentes: a regra olha só as sessões seguidas.
 */
function recentSessions(db: Reader, userId: string, exerciseId: string): RecentSession[] {
  const rows = db
    .select({ exercise: sessionExercises, session: workoutSessions })
    .from(sessionExercises)
    .innerJoin(workoutSessions, eq(workoutSessions.id, sessionExercises.sessionId))
    .where(
      and(
        eq(sessionExercises.userId, userId),
        eq(sessionExercises.exerciseId, exerciseId),
        eq(workoutSessions.status, 'completed'),
        isNull(sessionExercises.deletedAt),
        isNull(workoutSessions.deletedAt),
      ),
    )
    .orderBy(desc(workoutSessions.finishedAt), desc(sessionExercises.id))
    .limit(progressionConfig.consecutiveSessions)
    .all();
  return rows.map(({ exercise, session }) => {
    const sets = db
      .select()
      .from(sessionSets)
      .where(and(eq(sessionSets.sessionExerciseId, exercise.id), isNull(sessionSets.deletedAt)))
      .all();
    return {
      sessionExerciseId: exercise.id,
      status: 'completed',
      finishedAt: session.finishedAt!,
      environmentId: session.environmentId,
      prescription: prescriptionOf(fromSnapshot(exercise.prescriptionSnapshot)),
      effort: exercise.effort as RecentSession['effort'],
      hadPain: exercise.hadPain,
      sets: sets.map((s) => ({
        isWarmup: s.isWarmup,
        reps: s.reps,
        durationS: s.durationS,
        loadKg: s.loadKg,
        completedAt: s.completedAt,
      })),
    };
  });
}

/**
 * Cria as sugestões da sessão que acabou de ser concluída, dentro da mesma transação, comparando
 * com o treino como ficou depois de "Atualizar o treino" (decisão 128). Não recebem: exercício
 * pulado, avulso e treino fora do plano ativo; nem o exercício trocado só na sessão, que não é o do
 * treino. A pendente anterior do mesmo exercício do treino vira ignorada (decisão 131).
 */
export function createSessionSuggestions(
  inner: LocalContext,
  session: SessionView,
  workout: PlanWorkout | null,
): void {
  const preferences = createPreferencesRepository(inner).get();
  if (!workout || !preferences) return;
  const environment = workoutEnvironment(inner, workout);
  if (!environment) return;
  const environmentId =
    workout.environmentId ?? createEnvironmentsRepository(inner).getDefault()?.id ?? null;
  const catalogRepo = createCatalogRepository(inner.db);
  const catalog: Catalog = catalogRepo.domainCatalog({ ownerId: inner.userId });
  const everything = catalogRepo.domainCatalog({ ownerId: inner.userId, includeInactive: true });
  const byId = new Map<string, Exercise>(everything.exercises.map((e) => [e.id, e]));
  const planRows = new Map(workout.exercises.map((e) => [e.id, e]));
  const limitations = createLimitationsRepository(inner).areas();
  const blocked = createExercisePreferencesRepository(inner).blockedIds();

  write(inner, (tx) => {
    for (const entry of session.exercises) {
      if (entry.skipped || !entry.workoutExerciseId) continue;
      const row = planRows.get(entry.workoutExerciseId);
      const exercise = row && byId.get(row.exerciseId);
      if (!row || !exercise || row.exerciseId !== entry.exerciseId) continue;
      const suggestion = suggestProgression(
        rowPrescription(row, exercise.isUnilateral),
        recentSessions(tx, inner.userId, exercise.id),
        {
          exercise,
          workoutExerciseId: row.id,
          catalog,
          environment,
          environmentId,
          sessionMinutes: preferences.sessionMinutes,
          limitations,
          blockedExerciseIds: blocked,
        },
      );
      if (!suggestion) continue;
      const now = inner.now();
      const older = tx
        .select()
        .from(progressionSuggestions)
        .where(
          and(
            eq(progressionSuggestions.userId, inner.userId),
            eq(progressionSuggestions.workoutExerciseId, row.id),
            eq(progressionSuggestions.status, 'pending'),
            isNull(progressionSuggestions.deletedAt),
          ),
        )
        .all();
      for (const previous of older) {
        upsertRow(tx, inner, 'progression_suggestions', {
          ...previous,
          status: 'dismissed',
          updatedAt: now,
        });
      }
      upsertRow(tx, inner, 'progression_suggestions', {
        id: inner.newId(),
        userId: inner.userId,
        workoutExerciseId: row.id,
        sessionExerciseId: entry.id,
        action: suggestion.action,
        variable: suggestion.variable,
        currentValue: suggestion.currentValue,
        suggestedValue: suggestion.suggestedValue,
        suggestedExerciseId: suggestion.suggestedExerciseId,
        reasonCode: suggestion.reasonCode,
        message: suggestion.message,
        status: 'pending',
        algorithmVersion: suggestion.algorithmVersion,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    }
  });
}
