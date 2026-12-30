import { generatorConfig } from '../generator/config';
import type { Prescription, Range } from '../types';

/** Ponto médio da faixa (esclarecimento do prompt de testes: o tempo estimado usa o ponto médio). */
export const midpoint = (range: Range) => (range.min + range.max) / 2;

/**
 * Execução de uma série, em segundos (6.3). Repetições + tempo: o tempo é por repetição (CTL-03).
 * Só tempo: o tempo é da série (CTL-04). Só repetições: 4 s por repetição. Unilateral dobra.
 */
export function setExecutionSeconds(
  p: Pick<Prescription, 'reps' | 'seconds' | 'isUnilateral'>,
): number {
  const { secondsPerRep, unilateralFactor } = generatorConfig.time;
  let seconds = 0;
  if (p.reps && p.seconds) seconds = midpoint(p.reps) * midpoint(p.seconds);
  else if (p.seconds) seconds = midpoint(p.seconds);
  else if (p.reps) seconds = midpoint(p.reps) * secondsPerRep;
  return p.isUnilateral ? seconds * unilateralFactor : seconds;
}

/** Execução de todas as séries, sem descanso. */
export function totalExecutionSeconds(
  p: Pick<Prescription, 'sets' | 'reps' | 'seconds' | 'isUnilateral'>,
) {
  return p.sets * setExecutionSeconds(p);
}
