import { isLeapYear, parseDate } from './dates';

/** Um mês no formato 'AAAA-MM'. */
export type Month = string;

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

/** Domingo primeiro, como no calendário brasileiro. */
export const WEEKDAY_NAMES = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const pad = (n: number) => String(n).padStart(2, '0');

function parseMonth(month: Month): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const m = match ? Number(match[2]) : 0;
  if (!match || m < 1 || m > 12) throw new Error(`mês inválido: ${month}`);
  return { year: Number(match[1]), month: m };
}

/** O mês de uma data 'AAAA-MM-DD'. */
export const monthOf = (date: string): Month => date.slice(0, 7);

export function daysInMonth(month: Month): number {
  const { year, month: m } = parseMonth(month);
  return m === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[m - 1]!;
}

/** O mês `delta` meses depois (ou antes, se negativo). */
export function shiftMonth(month: Month, delta: number): Month {
  const { year, month: m } = parseMonth(month);
  const index = year * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** "janeiro de 2027". */
export function monthLabel(month: Month): string {
  const { year, month: m } = parseMonth(month);
  return `${MONTH_NAMES[m - 1]} de ${year}`;
}

/** Dia da semana de uma data, de 0 (domingo) a 6 (sábado), sem passar por `Date`. */
export function weekday(date: string): number {
  const { year, month, day } = parseDate(date);
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4] as const;
  const y = month < 3 ? year - 1 : year;
  return (
    (y +
      Math.floor(y / 4) -
      Math.floor(y / 100) +
      Math.floor(y / 400) +
      offsets[month - 1]! +
      day) %
    7
  );
}

/** "3 de janeiro, domingo". */
export function dayLabel(date: string): string {
  const { month, day } = parseDate(date);
  return `${day} de ${MONTH_NAMES[month - 1]}, ${WEEKDAY_NAMES[weekday(date)]}`;
}

/**
 * As semanas do mês para a grade do calendário, domingo primeiro: cada semana tem 7 posições, com
 * `null` antes do dia 1 e depois do último dia.
 */
export function monthGrid(month: Month): (string | null)[][] {
  const first = `${month}-01`;
  const cells: (string | null)[] = Array.from({ length: weekday(first) }, () => null);
  for (let day = 1; day <= daysInMonth(month); day += 1) cells.push(`${month}-${pad(day)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
