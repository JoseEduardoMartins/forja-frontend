import { formatDate, localDate } from '@/domain/time/dates';
import {
  formatMetric,
  isBetter,
  METRIC_LABELS,
  type MetricKind,
  type MetricPoint,
} from '@/domain/tracking/metrics';

/** A área do desenho, em unidades do `viewBox`; o SVG escala por igual para a largura da tela. */
export const CHART_BOX = { width: 320, height: 160, padding: 12 } as const;

export type ChartDot = { x: number; y: number };

/**
 * A posição de cada ponto (decisão 149): um por sessão, espaçados pela ordem das sessões; a altura
 * vai do menor valor (embaixo) ao maior (em cima). Com um ponto só ou todos iguais, a linha fica no
 * meio.
 */
export function chartDots(values: readonly number[]): ChartDot[] {
  const { width, height, padding } = CHART_BOX;
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const innerWidth = width - 2 * padding;
  const innerHeight = height - 2 * padding;
  return values.map((value, i) => ({
    x: values.length === 1 ? width / 2 : padding + (innerWidth * i) / (values.length - 1),
    y: span === 0 ? height / 2 : padding + innerHeight * (1 - (value - min) / span),
  }));
}

/** O melhor valor da série: o maior, ou o menor na carga assistida. */
export function bestValue(kind: MetricKind, points: readonly MetricPoint[]): number | null {
  return points.reduce<number | null>(
    (best, p) => (best === null || isBetter(kind, p.value, best) ? p.value : best),
    null,
  );
}

/** A data local de um ponto, como o app mostra. */
export const pointDate = (p: MetricPoint) => formatDate(localDate(p.finishedAt));

/**
 * O que o leitor de tela lê no lugar do desenho: a métrica, quantas sessões, a primeira, a última e
 * a melhor.
 */
export function chartDescription(kind: MetricKind, points: readonly MetricPoint[]): string {
  const label = METRIC_LABELS[kind];
  const first = points[0];
  const last = points.at(-1);
  const best = bestValue(kind, points);
  if (!first || !last || best === null) return `${label}: sem sessões`;
  const value = (v: number) => formatMetric(kind, v);
  if (points.length === 1)
    return `${label}: 1 sessão, ${value(first.value)} em ${pointDate(first)}`;
  return `${label} em ${points.length} sessões: primeira, ${value(first.value)} em ${pointDate(first)}; última, ${value(last.value)} em ${pointDate(last)}; melhor, ${value(best)}`;
}
