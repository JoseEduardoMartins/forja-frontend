import { formatDuration, formatKg, formatSecondsRange } from '../tracking/format';
import type { Exercise, Prescription, Range } from '../types';
import type { SessionSet } from './types';

const reps = (n: number) => (n === 1 ? '1 repetição' : `${n} repetições`);
const repsRange = (r: Range) => (r.min === r.max ? reps(r.max) : `${r.min}–${r.max} repetições`);

/** O que foi feito em todas as séries: o menor valor de cada controle ligado. */
export function achieved(p: Prescription, sets: readonly SessionSet[]): string {
  const least = (values: (number | null)[]) => Math.min(...values.map((v) => v ?? 0));
  const r = p.reps ? least(sets.map((s) => s.reps)) : null;
  const t = p.seconds ? least(sets.map((s) => s.durationS)) : null;
  if (r !== null && t !== null) return `${reps(r)} de ${formatDuration(t)}`;
  return r !== null ? reps(r) : formatDuration(t ?? 0);
}

/** Primeira frase: por que (PRO-41). */
export const REASONS = {
  pain: 'Você sentiu dor neste exercício.',
  insufficient_data: 'Menos da metade das séries foi concluída.',
  no_comparable_session: 'O último treino deste exercício teve outra carga ou outros controles.',
  all_at_max: (done: string) => `Você completou ${done} em todas as séries.`,
  easy_twice: 'Você achou leve nos 2 últimos treinos.',
  below_min_hard: (min: string) =>
    `A maioria das séries ficou abaixo de ${min} e você achou pesado.`,
  below_min_twice: (min: string) =>
    `A maioria das séries ficou abaixo de ${min} nos 2 últimos treinos.`,
  within_range: 'Você está dentro da faixa.',
} as const;

/** Segunda frase: o que fazer. */
export const ADVICE = {
  pain: 'Troque por outro exercício. Se a dor continuar, pare e procure um profissional de saúde.',
  insufficient_data: 'Mantenha o treino e registre todas as séries da próxima vez.',
  no_comparable_session: 'Mantenha o treino e compare no próximo.',
  keepGoing: (goal: string) => `Mantenha e tente chegar a ${goal} em todas as séries.`,
  bigJump: (next: number, goal: string) =>
    `O próximo peso, ${formatKg(next)}, é um salto grande: antes, tente ${goal} em todas as séries.`,
  load: (kg: number, start: string | null) =>
    `Tente ${formatKg(kg)} no próximo treino${start ? `, começando com ${start}` : ''}.`,
  lessHelp: (kg: number) => `Tente reduzir a ajuda para ${formatKg(kg)} no próximo treino.`,
  moreHelp: (kg: number) => `Tente aumentar a ajuda para ${formatKg(kg)} no próximo treino.`,
  repsRange: (r: Range) => `Tente ${repsRange(r)} no próximo treino.`,
  timeRange: (r: Range, perRep: boolean) =>
    `Tente ${formatSecondsRange(r)}${perRep ? ' por repetição' : ''} no próximo treino.`,
  harder: (e: Exercise) => `Tente uma variação mais difícil: ${e.name}.`,
  easier: (e: Exercise) => `Tente uma variação mais fácil: ${e.name}.`,
  slowerTempo:
    'Não há variação mais difícil possível neste lugar: faça o movimento mais devagar ou com uma pausa.',
  sessionLimit: 'O tempo já chegou à duração do seu treino: mantenha.',
  cannotReduce: 'Mantenha e descanse um pouco mais entre as séries.',
} as const;

export const describeReps = reps;
export const describeTime = formatDuration;
