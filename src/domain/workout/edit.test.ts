import { buildPrescription } from '../../../tests/builders/domain';
import {
  CONTROL_DEFAULTS,
  LastControlError,
  PRESCRIPTION_MESSAGES,
  setControl,
  validatePrescription,
} from './edit';

const repsOnly = buildPrescription({ reps: { min: 10, max: 15 }, seconds: null, loadMode: null });

describe('controles no treino (decisão 94)', () => {
  it('TRN-06: ligar repetições preenche 8–12; ligar tempo, 30–60 s', () => {
    const timeOnly = buildPrescription({ reps: null, seconds: { min: 40, max: 40 } });
    expect(setControl(timeOnly, 'reps', true, 'total').reps).toEqual({ min: 8, max: 12 });
    expect(setControl(repsOnly, 'time', true, 'total').seconds).toEqual({ min: 30, max: 60 });
    expect(CONTROL_DEFAULTS).toEqual({ reps: { min: 8, max: 12 }, seconds: { min: 30, max: 60 } });
  });

  it('TRN-06: ligar a carga usa o significado do catálogo, com a carga vazia', () => {
    expect(setControl(repsOnly, 'load', true, 'per_side')).toMatchObject({
      loadMode: 'per_side',
      loadKg: null,
    });
  });

  it('CTL-02: desligar apaga os valores (null, nunca 0)', () => {
    const full = buildPrescription({
      reps: { min: 3, max: 5 },
      seconds: { min: 10, max: 20 },
      loadKg: 20,
      loadMode: 'total',
    });
    expect(setControl(full, 'reps', false, 'total').reps).toBeNull();
    expect(setControl(full, 'time', false, 'total').seconds).toBeNull();
    expect(setControl(full, 'load', false, 'total')).toMatchObject({
      loadMode: null,
      loadKg: null,
    });
  });

  it('CTL-01: o último entre repetições e tempo não pode ser desligado', () => {
    expect(() => setControl(repsOnly, 'reps', false, 'total')).toThrow(LastControlError);
    const timeOnly = buildPrescription({ reps: null, seconds: { min: 30, max: 30 } });
    expect(() => setControl(timeOnly, 'time', false, 'total')).toThrow(LastControlError);
  });

  it('TRN-06: pedir o estado que já está não muda nada', () => {
    expect(setControl(repsOnly, 'reps', true, 'total')).toBe(repsOnly);
    expect(setControl(repsOnly, 'load', false, 'total')).toBe(repsOnly);
  });
});

describe('limites da prescrição (decisão 94)', () => {
  it.each([
    ['séries 1 e 10', { sets: 1 }, {}],
    ['séries 10', { sets: 10 }, {}],
    ['séries 0', { sets: 0 }, { sets: PRESCRIPTION_MESSAGES.sets }],
    ['séries 11', { sets: 11 }, { sets: PRESCRIPTION_MESSAGES.sets }],
    ['séries 2,5', { sets: 2.5 }, { sets: PRESCRIPTION_MESSAGES.sets }],
    ['repetições 10–10', { reps: { min: 10, max: 10 } }, {}],
    ['repetições 12–8', { reps: { min: 12, max: 8 } }, { reps: PRESCRIPTION_MESSAGES.reps }],
    ['repetições 0–5', { reps: { min: 0, max: 5 } }, { reps: PRESCRIPTION_MESSAGES.reps }],
    ['repetições até 101', { reps: { min: 8, max: 101 } }, { reps: PRESCRIPTION_MESSAGES.reps }],
    ['tempo até 4 h', { reps: null, seconds: { min: 1, max: 14400 } }, {}],
    [
      'tempo acima de 4 h',
      { reps: null, seconds: { min: 60, max: 14401 } },
      { seconds: PRESCRIPTION_MESSAGES.seconds },
    ],
    [
      'sem repetições nem tempo',
      { reps: null, seconds: null },
      { controls: PRESCRIPTION_MESSAGES.controls },
    ],
    ['carga 2,55 kg', { loadKg: 2.55, loadMode: 'total' as const }, {}],
    ['carga 0 kg', { loadKg: 0, loadMode: 'total' as const }, {}],
    ['carga 1000 kg', { loadKg: 1000, loadMode: 'total' as const }, {}],
    [
      'carga 2,555 kg',
      { loadKg: 2.555, loadMode: 'total' as const },
      { loadKg: PRESCRIPTION_MESSAGES.loadKg },
    ],
    [
      'carga negativa',
      { loadKg: -1, loadMode: 'total' as const },
      { loadKg: PRESCRIPTION_MESSAGES.loadKg },
    ],
    [
      'carga sem significado',
      { loadKg: 10, loadMode: null },
      { loadKg: PRESCRIPTION_MESSAGES.loadKg },
    ],
    ['descanso 0', { restSeconds: 0 }, {}],
    ['descanso 30 min', { restSeconds: 1800 }, {}],
    [
      'descanso 30 min e 1 s',
      { restSeconds: 1801 },
      { restSeconds: PRESCRIPTION_MESSAGES.restSeconds },
    ],
  ])('TRN-07: %s', (_, override, expected) => {
    expect(validatePrescription(buildPrescription(override))).toEqual(expected);
  });
});
