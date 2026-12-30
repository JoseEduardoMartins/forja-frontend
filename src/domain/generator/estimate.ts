import { totalExecutionSeconds } from '../tracking/execution-time';
import type { Prescription } from '../types';
import { generatorConfig } from './config';

/** Um exercício: séries × execução + (séries − 1) × descanso + troca de exercício (6.3). */
export function exerciseSeconds(p: Prescription): number {
  const rests = Math.max(0, p.sets - 1) * p.restSeconds;
  return totalExecutionSeconds(p) + rests + generatorConfig.time.changeoverSeconds;
}

/** O treino do dia: aquecimento + a soma dos exercícios. */
export function workoutSeconds(prescriptions: readonly Prescription[]): number {
  return prescriptions.reduce<number>(
    (sum, p) => sum + exerciseSeconds(p),
    generatorConfig.time.warmupSeconds,
  );
}
