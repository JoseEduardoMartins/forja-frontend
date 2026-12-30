import type { Prescription } from '../types';
import { generatorConfig } from './config';
import { workoutSeconds } from './estimate';
import type { ExerciseRole } from './types';

type Entry = { role: ExerciseRole; prescription: Prescription; isLocked: boolean };

/** Limite do dia: o tempo escolhido mais 10% de tolerância (GER-13). */
export function dayLimitSeconds(sessionMinutes: number): number {
  const { secondsPerMinute, tolerance } = generatorConfig.time;
  return sessionMinutes * secondsPerMinute * (1 + tolerance);
}

const fits = (entries: readonly Entry[], limit: number) =>
  workoutSeconds(entries.map((e) => e.prescription)) <= limit;

/**
 * Ajuste ao tempo (6.2, etapa 6): tira primeiro os isoladores, de trás para a frente, com o cardio
 * do emagrecimento junto (decisão 8); depois reduz séries, sempre do exercício com mais séries.
 * Se ainda passar, tira exercícios do fim (decisão 49), preservando o de equilíbrio dos 60+.
 * Exercício travado nunca sai nem muda.
 */
export function fitToTime<T extends Entry>(
  entries: readonly T[],
  limitSeconds: number,
): { entries: T[]; trimmed: boolean } {
  let list = entries.map((e) => ({ ...e, prescription: { ...e.prescription } }));

  const removeLast = (match: (e: T) => boolean) => {
    const index = list.findLastIndex((e) => !e.isLocked && match(e));
    if (index < 0) return false;
    list = list.filter((_, i) => i !== index);
    return true;
  };

  while (
    !fits(list, limitSeconds) &&
    removeLast((e) => e.role === 'isolation' || e.role === 'cardio')
  );

  while (!fits(list, limitSeconds)) {
    const candidates = list.filter((e) => !e.isLocked && e.prescription.sets > 1);
    if (candidates.length === 0) break;
    const most = candidates.reduce((a, e) => (e.prescription.sets >= a.prescription.sets ? e : a));
    most.prescription.sets -= 1;
  }

  let trimmed = false;
  while (!fits(list, limitSeconds) && removeLast((e) => e.role !== 'balance')) trimmed = true;
  return { entries: list, trimmed };
}
