import type { SessionSet } from '../progression/types';
import type { MovementPattern, Prescription } from '../types';
import { formatDuration, formatKg, formatNumber } from './format';

/**
 * O que se mede em um exercício (decisões 137 e 138). `assistance`: carga assistida, em que menos é
 * melhor. `total_time`: cardio, somando as séries.
 */
export type MetricKind = 'load' | 'assistance' | 'reps' | 'time' | 'total_time';

type Controls = Pick<Prescription, 'reps' | 'seconds' | 'loadMode'>;

/** Métrica do gráfico (decisão 138). */
export function chartMetric(p: Controls, movementPattern: MovementPattern): MetricKind {
  const kind = recordMetric(p);
  return kind === 'time' && movementPattern === 'cardio' ? 'total_time' : kind;
}

/**
 * Métrica do recorde (decisão 137): com carga, a carga (na assistida, a menor ajuda); sem carga,
 * as repetições de uma série; só com tempo, o tempo de uma série.
 */
export function recordMetric(p: Controls): MetricKind {
  if (p.loadMode !== null) return p.loadMode === 'assisted' ? 'assistance' : 'load';
  if (p.reps !== null) return 'reps';
  return 'time';
}

/** O valor de cada série para a métrica; `null` quando a série não o tem. */
function valueOf(kind: MetricKind, set: SessionSet): number | null {
  if (kind === 'load' || kind === 'assistance') return set.loadKg;
  if (kind === 'reps') return set.reps;
  return set.durationS;
}

/**
 * O valor da sessão (decisão 138): só séries concluídas que não são de aquecimento e que têm o
 * valor. `null` quando nenhuma serve.
 */
export function sessionValue(kind: MetricKind, sets: readonly SessionSet[]): number | null {
  const values = sets
    .filter((s) => !s.isWarmup && s.completedAt !== null)
    .map((s) => valueOf(kind, s))
    .filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  if (kind === 'total_time') return values.reduce((a, b) => a + b, 0);
  return kind === 'assistance' ? Math.min(...values) : Math.max(...values);
}

/** `a` é melhor que `b`: na assistida, menos ajuda; nas outras, mais. */
export const isBetter = (kind: MetricKind, a: number, b: number) =>
  kind === 'assistance' ? a < b : a > b;

export const METRIC_LABELS: Record<MetricKind, string> = {
  load: 'Maior carga',
  assistance: 'Menor ajuda',
  reps: 'Melhor série',
  time: 'Maior tempo',
  total_time: 'Tempo total',
};

/** O valor em texto: "42,5 kg", "12 repetições", "1 min 30 s". */
export function formatMetric(kind: MetricKind, value: number): string {
  if (kind === 'load' || kind === 'assistance') return formatKg(value);
  if (kind === 'reps') return `${formatNumber(value)} ${value === 1 ? 'repetição' : 'repetições'}`;
  return formatDuration(value);
}

/** Mesmos controles ligados (decisão 137), sem olhar a carga. */
export const sameControls = (a: Controls, b: Controls) =>
  (a.reps === null) === (b.reps === null) &&
  (a.seconds === null) === (b.seconds === null) &&
  (a.loadMode === null) === (b.loadMode === null);

/** Um ponto do gráfico de um exercício. */
export type MetricPoint = { sessionId: string; finishedAt: string; value: number };

export type ExerciseSession = {
  sessionId: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  finishedAt: string | null;
  prescription: Controls;
  sets: readonly SessionSet[];
};

/**
 * Os pontos do gráfico (decisão 138), do mais antigo ao mais recente: só sessões concluídas, com a
 * métrica da mais recente. Sessões com outros controles medem outra coisa e ficam de fora.
 */
export function metricSeries(
  sessions: readonly ExerciseSession[],
  movementPattern: MovementPattern,
): { kind: MetricKind; points: MetricPoint[] } | null {
  const done = sessions
    .filter((s) => s.status === 'completed' && s.finishedAt !== null)
    .sort((a, b) => a.finishedAt!.localeCompare(b.finishedAt!));
  const latest = done.at(-1);
  if (!latest) return null;
  const kind = chartMetric(latest.prescription, movementPattern);
  const points = done
    .filter((s) => sameControls(s.prescription, latest.prescription))
    .flatMap((s) => {
      const value = sessionValue(kind, s.sets);
      return value === null ? [] : [{ sessionId: s.sessionId, finishedAt: s.finishedAt!, value }];
    });
  return { kind, points };
}
