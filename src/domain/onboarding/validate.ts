import { isOldEnough, MINIMUM_AGE } from '../profile/age';
import { PREFERENCE_LIMITS } from '../profile/preferences';
import { isLeapYear, parseDate } from '../time/dates';
import type { OnboardingAnswers } from './steps';

/** Iguais às constraints do Postgres (`profiles` e `body_measurements`). */
export const PROFILE_LIMITS = {
  name: { max: 100 },
  heightCm: { min: 50, max: 260, decimals: 1 },
  weightKg: { above: 0, below: 500, decimals: 2 },
} as const;

/** Opções de duração da sessão, em minutos, dentro de 20 a 120 (decisão 74). */
export const SESSION_MINUTE_OPTIONS = [20, 30, 45, 60, 75, 90, 120] as const;

/** Opções de dias por semana: de 1 a 6. */
export const DAY_OPTIONS = Array.from(
  { length: PREFERENCE_LIMITS.daysPerWeek.max - PREFERENCE_LIMITS.daysPerWeek.min + 1 },
  (_, i) => PREFERENCE_LIMITS.daysPerWeek.min + i,
);

export const PROFILE_MESSAGES = {
  nameRequired: 'Informe seu nome.',
  nameTooLong: `Use até ${PROFILE_LIMITS.name.max} caracteres.`,
  birthDateFormat: 'Use o formato DD/MM/AAAA.',
  birthDateFuture: 'A data de nascimento não pode ser depois de hoje.',
  underage: `O Forja é para maiores de ${MINIMUM_AGE} anos. Confira a data de nascimento.`,
  height: `Informe a altura em centímetros, entre ${PROFILE_LIMITS.heightCm.min} e ${PROFILE_LIMITS.heightCm.max}.`,
  weight: `Informe o peso em quilos, maior que ${PROFILE_LIMITS.weightKg.above} e menor que ${PROFILE_LIMITS.weightKg.below}.`,
} as const;

function daysInMonth(year: number, month: number): number {
  const FEBRUARY = 2;
  if (month === FEBRUARY) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** 'DD/MM/AAAA' → 'AAAA-MM-DD'; `null` se não for uma data que existe. */
export function parseBirthDate(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [, dd, mm, yyyy] = match as unknown as [string, string, string, string];
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/** 'AAAA-MM-DD' → 'DD/MM/AAAA', para mostrar de novo o que foi guardado. */
export function formatBirthDate(iso: string): string {
  const { year, month, day } = parseDate(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(day)}/${pad(month)}/${year}`;
}

/** Põe as barras enquanto a pessoa digita só os números: '2005' → '20/05'. */
export function maskBirthDate(typed: string): string {
  const digits = typed.replace(/\D/g, '').slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean);
  return parts.join('/');
}

/**
 * Número digitado com vírgula ou ponto e até `decimals` casas: '72,5' → 72.5. `null` se não for
 * um número assim.
 */
export function parseDecimal(text: string, decimals: number): number | null {
  const normalized = text.trim().replace(',', '.');
  const pattern = decimals > 0 ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  return pattern.test(normalized) ? Number(normalized) : null;
}

/** Número guardado → texto com vírgula, para mostrar de novo: 72.5 → '72,5'. */
export function formatDecimal(value: number): string {
  return String(value).replace('.', ',');
}

export type ProfileInput = {
  name: string;
  birthDate: string;
  heightCm: string;
  weightKg: string;
  sex: OnboardingAnswers['sex'];
};

export type ProfileErrors = Partial<Record<'name' | 'birthDate' | 'heightCm' | 'weightKg', string>>;

export type ProfileValue = Required<
  Pick<OnboardingAnswers, 'name' | 'birthDate' | 'heightCm' | 'weightKg' | 'sex'>
>;

/**
 * Valida o passo dos dados como o banco validaria. Menor de 18 anos não avança (decisão 67).
 * `today` é a data local ('AAAA-MM-DD').
 */
export function validateProfileStep(
  input: ProfileInput,
  today: string,
): { ok: true; value: ProfileValue } | { ok: false; errors: ProfileErrors } {
  const errors: ProfileErrors = {};
  const name = input.name.trim();
  if (!name) errors.name = PROFILE_MESSAGES.nameRequired;
  else if (name.length > PROFILE_LIMITS.name.max) errors.name = PROFILE_MESSAGES.nameTooLong;

  const birthDate = parseBirthDate(input.birthDate);
  if (!birthDate) errors.birthDate = PROFILE_MESSAGES.birthDateFormat;
  else if (birthDate > today) errors.birthDate = PROFILE_MESSAGES.birthDateFuture;
  else if (!isOldEnough(birthDate, today)) errors.birthDate = PROFILE_MESSAGES.underage;

  const { heightCm: h, weightKg: w } = PROFILE_LIMITS;
  const heightCm = parseDecimal(input.heightCm, h.decimals);
  if (heightCm === null || heightCm < h.min || heightCm > h.max) {
    errors.heightCm = PROFILE_MESSAGES.height;
  }
  const weightKg = parseDecimal(input.weightKg, w.decimals);
  if (weightKg === null || weightKg <= w.above || weightKg >= w.below) {
    errors.weightKg = PROFILE_MESSAGES.weight;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      birthDate: birthDate!,
      heightCm: heightCm!,
      weightKg: weightKg!,
      sex: input.sex ?? null,
    },
  };
}

/**
 * O passo já tem resposta para avançar? Prioridades são opcionais; nas limitações, a lista vazia
 * ("nenhuma") vale, mas não ter respondido não.
 */
export function isStepAnswered(
  step: 'goal' | 'level' | 'days' | 'duration' | 'style' | 'priorities' | 'limitations',
  answers: OnboardingAnswers,
): boolean {
  switch (step) {
    case 'goal':
      return answers.goal !== undefined;
    case 'level':
      return answers.level !== undefined;
    case 'days':
      return answers.daysPerWeek !== undefined;
    case 'duration':
      return answers.sessionMinutes !== undefined;
    case 'style':
      return answers.trainingStyle !== undefined;
    case 'priorities':
      return true;
    case 'limitations':
      return answers.limitations !== undefined;
  }
}
