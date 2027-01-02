import { and, desc, eq, gte, inArray, isNull, lt, ne, or } from 'drizzle-orm';

import { loadSource } from '@/domain/environment/loads';
import { isEnvironmentBound } from '@/domain/generator/prescription';
import type { SessionSet } from '@/domain/progression/types';
import { metricSeries, type MetricKind, type MetricPoint } from '@/domain/tracking/metrics';
import { environmentFromSnapshot, fromSnapshot, prescriptionOf } from '@/domain/tracking/snapshot';
import { sessionSummary, type PastExercise, type SessionSummary } from '@/domain/tracking/summary';
import { DEFAULT_TIME_ZONE, localDate } from '@/domain/time/dates';
import type { Prescription } from '@/domain/types';

import type { LocalContext } from '../local/context';
import { sessionExercises, sessionSets, workoutSessions } from '../local/schema';
import { createCatalogRepository } from './catalog';
import { createSessionsRepository, type SessionView } from './sessions';

/** Sessões por página no histórico (decisão 139). */
export const HISTORY_PAGE_SIZE = 20;

/** Onde a página seguinte começa: a sessão mais antiga da página anterior. */
export type HistoryCursor = { startedAt: string; id: string };

export type HistoryEntry = {
  id: string;
  /** O nome copiado na sessão. */
  workoutName: string;
  environmentName: string | null;
  /** Descartadas aparecem marcadas (decisão 139). */
  status: 'completed' | 'abandoned';
  startedAt: string;
  finishedAt: string | null;
  exercises: number;
  /** Séries concluídas, sem aquecimento. */
  workingSets: number;
};

export type HistoryPage = { entries: HistoryEntry[]; next: HistoryCursor | null };

export type SessionDetail = {
  session: SessionView;
  /** Só para sessão concluída (EXE-19). */
  summary: SessionSummary | null;
};

const toSet = (s: typeof sessionSets.$inferSelect): SessionSet => ({
  isWarmup: s.isWarmup,
  reps: s.reps,
  durationS: s.durationS,
  loadKg: s.loadKg,
  completedAt: s.completedAt,
});

/** Um dia antes e um depois, em ISO: cobre qualquer fuso na hora de filtrar o mês pela data local. */
function monthBounds(month: string): { from: string; to: string } {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const day = 24 * 60 * 60 * 1000;
  return {
    from: new Date(Date.UTC(year, m - 1, 1) - day).toISOString(),
    to: new Date(Date.UTC(year, m, 1) + day).toISOString(),
  };
}

/**
 * O histórico no aparelho (Fase 8): lista em páginas da mais recente para a mais antiga, dias
 * treinados no calendário, detalhe com resumo e a série de cada exercício para o gráfico. Tudo sai
 * das cópias guardadas na sessão, então exercício próprio ou desativado continua visível (EXE-09).
 */
export function createHistoryRepository(ctx: LocalContext) {
  const { db } = ctx;
  const mine = and(eq(workoutSessions.userId, ctx.userId), isNull(workoutSessions.deletedAt));
  const closed = ne(workoutSessions.status, 'in_progress');

  /** O mesmo exercício em todas as sessões, com a prescrição copiada e as séries. */
  function exerciseHistory(exerciseIds: readonly string[]): (PastExercise & { id: string })[] {
    if (exerciseIds.length === 0) return [];
    const rows = db
      .select({ exercise: sessionExercises, session: workoutSessions })
      .from(sessionExercises)
      .innerJoin(workoutSessions, eq(workoutSessions.id, sessionExercises.sessionId))
      .where(
        and(
          mine,
          eq(sessionExercises.userId, ctx.userId),
          isNull(sessionExercises.deletedAt),
          inArray(sessionExercises.exerciseId, [...exerciseIds]),
        ),
      )
      .all();
    const ids = rows.map((r) => r.exercise.id);
    const sets = new Map<string, SessionSet[]>();
    for (const s of ids.length === 0
      ? []
      : db
          .select()
          .from(sessionSets)
          .where(and(inArray(sessionSets.sessionExerciseId, ids), isNull(sessionSets.deletedAt)))
          .all()) {
      const list = sets.get(s.sessionExerciseId) ?? [];
      list.push(toSet(s));
      sets.set(s.sessionExerciseId, list);
    }
    return rows.map(({ exercise, session }) => ({
      id: exercise.id,
      sessionId: session.id,
      exerciseId: exercise.exerciseId,
      status: session.status as PastExercise['status'],
      finishedAt: session.finishedAt,
      environmentId: session.environmentId,
      prescription: prescriptionOf(fromSnapshot(exercise.prescriptionSnapshot)),
      sets: sets.get(exercise.id) ?? [],
    }));
  }

  function summaryOf(session: SessionView): SessionSummary {
    const catalog = createCatalogRepository(db).domainCatalog({
      ownerId: ctx.userId,
      includeInactive: true,
    });
    const byId = new Map(catalog.exercises.map((e) => [e.id, e]));
    const copy = environmentFromSnapshot(session.environmentSnapshot);
    const environment = {
      space: 'normal' as const,
      allowsImpact: true,
      equipment: copy?.equipment ?? [],
    };
    const exercises = session.exercises.map((e) => {
      const prescription: Prescription = prescriptionOf(e.prescription);
      const exercise = byId.get(e.exerciseId);
      const source = exercise && copy ? loadSource(exercise, environment, catalog) : null;
      return {
        exerciseId: e.exerciseId,
        name: e.exerciseNameSnapshot,
        prescription,
        sets: e.sets.map(toSet),
        skipped: e.skipped,
        environmentBound: isEnvironmentBound(source, catalog),
      };
    });
    // O domínio conta só as outras sessões, concluídas antes desta.
    const past = exerciseHistory([...new Set(exercises.map((e) => e.exerciseId))]);
    return sessionSummary(
      {
        id: session.id,
        startedAt: session.startedAt,
        finishedAt: session.finishedAt!,
        environmentId: session.environmentId,
        exercises,
      },
      past,
    );
  }

  return {
    /** Uma página do histórico, sem as sessões em andamento (decisão 139, PERF-02). */
    page(cursor: HistoryCursor | null = null): HistoryPage {
      const after = cursor
        ? or(
            lt(workoutSessions.startedAt, cursor.startedAt),
            and(eq(workoutSessions.startedAt, cursor.startedAt), lt(workoutSessions.id, cursor.id)),
          )
        : undefined;
      const rows = db
        .select()
        .from(workoutSessions)
        .where(and(mine, closed, after))
        .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
        .limit(HISTORY_PAGE_SIZE + 1)
        .all();
      const shown = rows.slice(0, HISTORY_PAGE_SIZE);
      const ids = shown.map((r) => r.id);
      const exerciseRows =
        ids.length === 0
          ? []
          : db
              .select({ id: sessionExercises.id, sessionId: sessionExercises.sessionId })
              .from(sessionExercises)
              .where(
                and(inArray(sessionExercises.sessionId, ids), isNull(sessionExercises.deletedAt)),
              )
              .all();
      const sessionOf = new Map(exerciseRows.map((e) => [e.id, e.sessionId]));
      const counts = new Map<string, { exercises: number; workingSets: number }>();
      for (const e of exerciseRows) {
        const c = counts.get(e.sessionId) ?? { exercises: 0, workingSets: 0 };
        c.exercises += 1;
        counts.set(e.sessionId, c);
      }
      if (exerciseRows.length > 0) {
        for (const s of db
          .select({
            sessionExerciseId: sessionSets.sessionExerciseId,
            isWarmup: sessionSets.isWarmup,
            completedAt: sessionSets.completedAt,
          })
          .from(sessionSets)
          .where(
            and(
              inArray(
                sessionSets.sessionExerciseId,
                exerciseRows.map((e) => e.id),
              ),
              isNull(sessionSets.deletedAt),
            ),
          )
          .all()) {
          if (s.isWarmup || s.completedAt === null) continue;
          counts.get(sessionOf.get(s.sessionExerciseId)!)!.workingSets += 1;
        }
      }
      const last = shown.at(-1);
      return {
        entries: shown.map((r) => ({
          id: r.id,
          workoutName: r.workoutNameSnapshot,
          environmentName: environmentFromSnapshot(r.environmentSnapshot)?.name ?? null,
          status: r.status as HistoryEntry['status'],
          startedAt: r.startedAt,
          finishedAt: r.finishedAt,
          exercises: counts.get(r.id)?.exercises ?? 0,
          workingSets: counts.get(r.id)?.workingSets ?? 0,
        })),
        next:
          rows.length > HISTORY_PAGE_SIZE && last
            ? { startedAt: last.startedAt, id: last.id }
            : null,
      };
    },

    /**
     * Os dias do mês (`AAAA-MM`) com sessão concluída, pela data local do início, no fuso do
     * usuário (decisão 139).
     */
    trainedDays(month: string, timeZone: string = DEFAULT_TIME_ZONE): string[] {
      const { from, to } = monthBounds(month);
      const rows = db
        .select({ startedAt: workoutSessions.startedAt })
        .from(workoutSessions)
        .where(
          and(
            mine,
            eq(workoutSessions.status, 'completed'),
            gte(workoutSessions.startedAt, from),
            lt(workoutSessions.startedAt, to),
          ),
        )
        .all();
      const days = new Set(
        rows
          .map((r) => localDate(r.startedAt, timeZone))
          .filter((day) => day.startsWith(`${month}-`)),
      );
      return [...days].sort();
    },

    /** A sessão com as séries e, se concluída, o resumo com os recordes (EXE-09, EXE-19). */
    detail(sessionId: string): SessionDetail | null {
      const session = createSessionsRepository(ctx).get(sessionId);
      if (!session) return null;
      return {
        session,
        summary: session.status === 'completed' && session.finishedAt ? summaryOf(session) : null,
      };
    },

    /** Os pontos do gráfico de um exercício (decisão 138); `null` sem sessão concluída. */
    series(exerciseId: string): { kind: MetricKind; points: MetricPoint[] } | null {
      const exercise = createCatalogRepository(db)
        .domainCatalog({ ownerId: ctx.userId, includeInactive: true })
        .exercises.find((e) => e.id === exerciseId);
      if (!exercise) return null;
      return metricSeries(exerciseHistory([exerciseId]), exercise.movementPattern);
    },
  };
}
