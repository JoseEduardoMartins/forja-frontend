import { parseDate } from '../time/dates';

/** Idade mínima para usar o app (USR-01). */
export const MINIMUM_AGE = 18;

/**
 * Idade em anos completos na data local `today` ('AAAA-MM-DD'). Quem nasceu em 29/02 faz
 * aniversário em 1º/03 nos anos comuns (DAT-02): como o ano comum não tem 29/02, comparar mês e dia
 * já dá isso (28/02 ainda não fez; 1º/03 já fez).
 */
export function ageOn(birthDate: string, today: string): number {
  const birth = parseDate(birthDate);
  const now = parseDate(today);
  const hadBirthday =
    now.month > birth.month || (now.month === birth.month && now.day >= birth.day);
  return now.year - birth.year - (hadBirthday ? 0 : 1);
}

export function isOldEnough(birthDate: string, today: string): boolean {
  return ageOn(birthDate, today) >= MINIMUM_AGE;
}
