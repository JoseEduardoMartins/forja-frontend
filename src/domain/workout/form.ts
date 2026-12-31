import type { LoadMode, Prescription } from '../types';
import {
  PRESCRIPTION_MESSAGES,
  setControl,
  validatePrescription,
  type Control,
  type PrescriptionErrors,
} from './edit';

/** Os campos da tela de edição do exercício, como a pessoa digita. */
export type PrescriptionForm = {
  sets: string;
  reps: boolean;
  repsMin: string;
  repsMax: string;
  time: boolean;
  secondsMin: string;
  secondsMax: string;
  load: boolean;
  loadMode: LoadMode | null;
  loadKg: string;
  restSeconds: string;
};

const text = (n: number | null | undefined) =>
  n === null || n === undefined ? '' : String(n).replace('.', ',');

/** A prescrição gravada nos campos da tela; carga em pt-BR ("2,5"). */
export function formFromPrescription(p: Prescription): PrescriptionForm {
  return {
    sets: text(p.sets),
    reps: p.reps !== null,
    repsMin: text(p.reps?.min),
    repsMax: text(p.reps?.max),
    time: p.seconds !== null,
    secondsMin: text(p.seconds?.min),
    secondsMax: text(p.seconds?.max),
    load: p.loadMode !== null,
    loadMode: p.loadMode,
    loadKg: text(p.loadKg),
    restSeconds: text(p.restSeconds),
  };
}

const WHOLE = /^\d{1,5}$/;
/** Como no cadastro do ambiente: vírgula ou ponto como decimal, até duas casas. */
const DECIMAL = /^\d{1,4}(?:,\d{1,2}|\.\d{1,2})?$/;
/** Número inteiro digitado, `null` vazio, `NaN` inválido. */
const whole = (s: string) =>
  s.trim() === '' ? null : WHOLE.test(s.trim()) ? Number(s.trim()) : NaN;
const decimal = (s: string) =>
  s.trim() === '' ? null : DECIMAL.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN;

/**
 * Liga ou desliga um controle (decisão 94) com a mesma regra do domínio: ligar preenche a faixa
 * padrão, desligar apaga, e o último entre repetições e tempo não desliga (lança
 * `LastControlError`).
 */
export function toggleControl(
  form: PrescriptionForm,
  control: Control,
  on: boolean,
  catalogLoadMode: LoadMode,
): PrescriptionForm {
  const shape: Prescription = {
    sets: 1,
    reps: form.reps ? { min: 1, max: 1 } : null,
    seconds: form.time ? { min: 1, max: 1 } : null,
    loadKg: null,
    loadMode: form.load ? (form.loadMode ?? catalogLoadMode) : null,
    restSeconds: 0,
    isUnilateral: false,
  };
  const next = setControl(shape, control, on, catalogLoadMode);
  if (next === shape) return form;
  if (control === 'reps') {
    return { ...form, reps: on, repsMin: text(next.reps?.min), repsMax: text(next.reps?.max) };
  }
  if (control === 'time') {
    return {
      ...form,
      time: on,
      secondsMin: text(next.seconds?.min),
      secondsMax: text(next.seconds?.max),
    };
  }
  return { ...form, load: on, loadMode: next.loadMode, loadKg: '' };
}

export type ParsedForm =
  { ok: true; prescription: Prescription } | { ok: false; errors: PrescriptionErrors };

/**
 * Os campos → prescrição, com as mensagens dos limites (TRN-07). Texto que não é número dá a
 * mensagem do campo; carga vazia com a carga ligada fica sem meta.
 */
export function parsePrescriptionForm(form: PrescriptionForm, isUnilateral: boolean): ParsedForm {
  const errors: PrescriptionErrors = {};
  const sets = whole(form.sets);
  const reps = form.reps ? { min: whole(form.repsMin), max: whole(form.repsMax) } : null;
  const seconds = form.time ? { min: whole(form.secondsMin), max: whole(form.secondsMax) } : null;
  const loadKg = form.load ? decimal(form.loadKg) : null;
  const rest = whole(form.restSeconds);

  const bad = (n: number | null) => n === null || Number.isNaN(n);
  if (bad(sets)) errors.sets = PRESCRIPTION_MESSAGES.sets;
  if (reps && (bad(reps.min) || bad(reps.max))) errors.reps = PRESCRIPTION_MESSAGES.reps;
  if (seconds && (bad(seconds.min) || bad(seconds.max))) {
    errors.seconds = PRESCRIPTION_MESSAGES.seconds;
  }
  if (loadKg !== null && Number.isNaN(loadKg)) errors.loadKg = PRESCRIPTION_MESSAGES.loadKg;
  if (bad(rest)) errors.restSeconds = PRESCRIPTION_MESSAGES.restSeconds;

  const prescription: Prescription = {
    sets: sets ?? 0,
    reps: reps && { min: reps.min ?? 0, max: reps.max ?? 0 },
    seconds: seconds && { min: seconds.min ?? 0, max: seconds.max ?? 0 },
    loadKg: loadKg !== null && !Number.isNaN(loadKg) ? loadKg : null,
    loadMode: form.load ? form.loadMode : null,
    restSeconds: rest ?? 0,
    isUnilateral,
  };
  const all = { ...validatePrescription(prescription), ...errors };
  return Object.keys(all).length > 0 ? { ok: false, errors: all } : { ok: true, prescription };
}
