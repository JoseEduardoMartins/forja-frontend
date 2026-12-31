import type { LoadMode, Prescription, Range } from '../types';

/** Os limites das colunas de `workout_exercises` no Postgres (decisão 94). */
export const PRESCRIPTION_LIMITS = {
  sets: { min: 1, max: 10 },
  reps: { min: 1, max: 100 },
  seconds: { min: 1, max: 14400 },
  loadKg: { min: 0, max: 1000 },
  restSeconds: { min: 0, max: 1800 },
  notes: { max: 1000 },
} as const;

/** O que entra ao ligar um controle no treino (decisão 94). */
export const CONTROL_DEFAULTS = {
  reps: { min: 8, max: 12 },
  seconds: { min: 30, max: 60 },
} as const;

export type Control = 'reps' | 'time' | 'load';

export const isOn = (p: Prescription, control: Control) =>
  control === 'reps'
    ? p.reps !== null
    : control === 'time'
      ? p.seconds !== null
      : p.loadMode !== null;

export class LastControlError extends Error {
  constructor() {
    super('repetições ou tempo precisa continuar ligado');
    this.name = 'LastControlError';
  }
}

/**
 * Liga ou desliga um controle só neste treino, sem mexer no catálogo (CTL-07). Ligar preenche a
 * faixa padrão; ligar a carga usa o significado da carga do catálogo, com a carga vazia; desligar
 * apaga os valores (`null`, nunca 0). Repetições e tempo não podem ficar os dois desligados.
 */
export function setControl(
  p: Prescription,
  control: Control,
  on: boolean,
  catalogLoadMode: LoadMode,
): Prescription {
  if (isOn(p, control) === on) return p;
  if (control === 'reps') {
    if (!on && p.seconds === null) throw new LastControlError();
    return { ...p, reps: on ? { ...CONTROL_DEFAULTS.reps } : null };
  }
  if (control === 'time') {
    if (!on && p.reps === null) throw new LastControlError();
    return { ...p, seconds: on ? { ...CONTROL_DEFAULTS.seconds } : null };
  }
  return on
    ? { ...p, loadMode: catalogLoadMode, loadKg: null }
    : { ...p, loadMode: null, loadKg: null };
}

export type PrescriptionErrors = Partial<
  Record<'sets' | 'reps' | 'seconds' | 'loadKg' | 'restSeconds' | 'controls', string>
>;

export const PRESCRIPTION_MESSAGES = {
  sets: `Use de ${PRESCRIPTION_LIMITS.sets.min} a ${PRESCRIPTION_LIMITS.sets.max} séries.`,
  reps: `Use de ${PRESCRIPTION_LIMITS.reps.min} a ${PRESCRIPTION_LIMITS.reps.max} repetições, com o mínimo até o máximo.`,
  seconds: `Use de ${PRESCRIPTION_LIMITS.seconds.min} s a ${PRESCRIPTION_LIMITS.seconds.max / 3600} h, com o mínimo até o máximo.`,
  loadKg: `Use uma carga de ${PRESCRIPTION_LIMITS.loadKg.min} a ${PRESCRIPTION_LIMITS.loadKg.max} kg, com até duas casas.`,
  restSeconds: `Use um descanso de ${PRESCRIPTION_LIMITS.restSeconds.min} a ${PRESCRIPTION_LIMITS.restSeconds.max / 60} min.`,
  controls: 'Ligue repetições ou tempo.',
} as const;

const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
const range = (r: Range, min: number, max: number) =>
  whole(r.min, min, max) && whole(r.max, min, max) && r.min <= r.max;

/** O que impede gravar: as mesmas regras do `CHECK` de `workout_exercises`. */
export function validatePrescription(p: Prescription): PrescriptionErrors {
  const { sets, reps, seconds, loadKg, restSeconds } = PRESCRIPTION_LIMITS;
  const errors: PrescriptionErrors = {};
  if (!whole(p.sets, sets.min, sets.max)) errors.sets = PRESCRIPTION_MESSAGES.sets;
  if (p.reps === null && p.seconds === null) errors.controls = PRESCRIPTION_MESSAGES.controls;
  if (p.reps && !range(p.reps, reps.min, reps.max)) errors.reps = PRESCRIPTION_MESSAGES.reps;
  if (p.seconds && !range(p.seconds, seconds.min, seconds.max))
    errors.seconds = PRESCRIPTION_MESSAGES.seconds;
  if (
    p.loadKg !== null &&
    (p.loadMode === null ||
      !(p.loadKg >= loadKg.min && p.loadKg <= loadKg.max) ||
      Math.abs(Math.round(p.loadKg * 100) - p.loadKg * 100) > 1e-9)
  )
    errors.loadKg = PRESCRIPTION_MESSAGES.loadKg;
  if (!whole(p.restSeconds, restSeconds.min, restSeconds.max))
    errors.restSeconds = PRESCRIPTION_MESSAGES.restSeconds;
  return errors;
}
