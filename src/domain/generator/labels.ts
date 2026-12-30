import type { MovementPattern } from '../types';
import type { DayKind } from './config';

export const DAY_LABELS: Record<DayKind, string> = {
  full_body: 'Corpo inteiro',
  full_body_light: 'Corpo inteiro leve',
  upper: 'Superior',
  lower: 'Inferior',
  push: 'Empurrar',
  pull: 'Puxar',
  legs: 'Pernas',
  cardio_mobility: 'Cardio e mobilidade',
};

export const PATTERN_LABELS: Record<MovementPattern, string> = {
  squat: 'agachar',
  hinge: 'dobrar o quadril',
  lunge: 'afundo',
  horizontal_push: 'empurrar na horizontal',
  vertical_push: 'empurrar na vertical',
  horizontal_pull: 'puxar na horizontal',
  vertical_pull: 'puxar na vertical',
  isolation: 'isolador',
  core: 'abdômen e tronco',
  cardio: 'cardio',
  mobility: 'equilíbrio ou mobilidade',
};

export const START_LIGHT_HINT =
  'Comece leve, com um peso que permita fazer cerca de 3 repetições a mais.';

/** "Treino A – Superior": letra pela ordem do dia. */
export function dayName(index: number, kind: DayKind): string {
  const letter = String.fromCharCode('A'.charCodeAt(0) + index);
  return `Treino ${letter} – ${DAY_LABELS[kind]}`;
}
