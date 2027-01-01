import type { SessionSet } from '../progression/types';
import type { Prescription } from '../types';
import { isBetter, recordMetric, sameControls, sessionValue, type MetricKind } from './metrics';

type Controls = Pick<Prescription, 'reps' | 'seconds' | 'loadMode'>;

/** Um exercício da sessão que terminou. */
export type SummaryExercise = {
  exerciseId: string;
  /** O nome copiado na sessão. */
  name: string;
  prescription: Controls;
  sets: readonly SessionSet[];
  skipped: boolean;
  /** Carga de máquina ou polia: o recorde só vale no mesmo ambiente (decisão 137). */
  environmentBound: boolean;
};

/** O mesmo exercício em uma sessão anterior. */
export type PastExercise = {
  sessionId: string;
  exerciseId: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  finishedAt: string | null;
  environmentId: string | null;
  prescription: Controls;
  sets: readonly SessionSet[];
};

export type SessionRecord = {
  exerciseId: string;
  name: string;
  kind: MetricKind;
  value: number;
  /** O melhor valor anterior, superado agora. */
  previous: number;
};

export type SessionSummary = {
  durationSeconds: number;
  /** Séries concluídas, sem aquecimento. */
  workingSets: number;
  warmupSets: number;
  skippedExercises: number;
  records: SessionRecord[];
};

const done = (s: SessionSet) => s.completedAt !== null;

/**
 * O resumo da sessão (EXE-19): duração, séries concluídas e recordes. Recorde é superar o melhor
 * valor de todas as sessões concluídas antes desta, com os mesmos controles (decisão 137); na
 * primeira vez não há recorde.
 */
export function sessionSummary(
  session: {
    id: string;
    startedAt: string;
    finishedAt: string;
    environmentId: string | null;
    exercises: readonly SummaryExercise[];
  },
  past: readonly PastExercise[],
): SessionSummary {
  const sets = session.exercises.flatMap((e) => e.sets).filter(done);
  const elapsed = Date.parse(session.finishedAt) - Date.parse(session.startedAt);

  const records: SessionRecord[] = [];
  const seen = new Set<string>();
  for (const exercise of session.exercises) {
    if (seen.has(exercise.exerciseId)) continue;
    seen.add(exercise.exerciseId);
    const kind = recordMetric(exercise.prescription);
    // O mesmo exercício duas vezes na sessão conta junto, se tiver os mesmos controles.
    const mine = session.exercises
      .filter(
        (e) =>
          e.exerciseId === exercise.exerciseId &&
          sameControls(e.prescription, exercise.prescription),
      )
      .flatMap((e) => e.sets);
    const value = sessionValue(kind, mine);
    if (value === null) continue;
    const before = past
      .filter(
        (p) =>
          p.exerciseId === exercise.exerciseId &&
          p.sessionId !== session.id &&
          p.status === 'completed' &&
          p.finishedAt !== null &&
          p.finishedAt < session.finishedAt &&
          sameControls(p.prescription, exercise.prescription) &&
          (!exercise.environmentBound || p.environmentId === session.environmentId),
      )
      .map((p) => sessionValue(kind, p.sets))
      .filter((v): v is number => v !== null);
    if (before.length === 0) continue;
    const best = before.reduce((a, b) => (isBetter(kind, b, a) ? b : a));
    if (isBetter(kind, value, best)) {
      records.push({
        exerciseId: exercise.exerciseId,
        name: exercise.name,
        kind,
        value,
        previous: best,
      });
    }
  }

  return {
    durationSeconds: Math.max(0, Math.floor(elapsed / 1000)),
    workingSets: sets.filter((s) => !s.isWarmup).length,
    warmupSets: sets.filter((s) => s.isWarmup).length,
    skippedExercises: session.exercises.filter((e) => e.skipped).length,
    records,
  };
}
