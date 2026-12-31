import { buildPrescription } from '../../../tests/builders/domain';
import { LastControlError, PRESCRIPTION_MESSAGES } from './edit';
import {
  formFromPrescription,
  parsePrescriptionForm,
  toggleControl,
  type PrescriptionForm,
} from './form';

const repsOnly = formFromPrescription(
  buildPrescription({
    sets: 3,
    reps: { min: 10, max: 15 },
    seconds: null,
    loadMode: null,
    loadKg: null,
    restSeconds: 60,
  }),
);
const parse = (form: PrescriptionForm) => parsePrescriptionForm(form, false);

describe('campos da edição do exercício', () => {
  it('TRN-06: ligar repetições preenche 8 e 12; ligar tempo, 30 e 60', () => {
    const timeOnly = formFromPrescription(
      buildPrescription({ reps: null, seconds: { min: 40, max: 40 } }),
    );
    expect(toggleControl(timeOnly, 'reps', true, 'total')).toMatchObject({
      reps: true,
      repsMin: '8',
      repsMax: '12',
    });
    expect(toggleControl(repsOnly, 'time', true, 'total')).toMatchObject({
      time: true,
      secondsMin: '30',
      secondsMax: '60',
    });
  });

  it('TRN-06: ligar a carga usa o significado do catálogo e deixa a carga vazia', () => {
    const on = toggleControl(repsOnly, 'load', true, 'per_side');
    expect(on).toMatchObject({ load: true, loadMode: 'per_side', loadKg: '' });
    expect(parse(on)).toMatchObject({
      ok: true,
      prescription: { loadMode: 'per_side', loadKg: null },
    });
  });

  it('CTL-01: o último entre repetições e tempo não desliga', () => {
    expect(() => toggleControl(repsOnly, 'reps', false, 'total')).toThrow(LastControlError);
  });

  it('CTL-02: desligar apaga os valores, que vão como null', () => {
    const both = toggleControl(repsOnly, 'time', true, 'total');
    const off = toggleControl(both, 'reps', false, 'total');
    expect(off).toMatchObject({ reps: false, repsMin: '', repsMax: '' });
    expect(parse(off)).toMatchObject({
      ok: true,
      prescription: { reps: null, seconds: { min: 30, max: 60 } },
    });
  });

  it('TRN-07: a prescrição gravada volta igual depois de passar pelos campos', () => {
    const p = buildPrescription({
      sets: 4,
      reps: { min: 6, max: 8 },
      seconds: { min: 10, max: 20 },
      loadKg: 22.5,
      loadMode: 'total',
      restSeconds: 90,
      isUnilateral: true,
    });
    const form = formFromPrescription(p);
    expect(form.loadKg).toBe('22,5');
    expect(parsePrescriptionForm(form, true)).toEqual({ ok: true, prescription: p });
  });

  it.each([
    ['séries vazias', { sets: '' }, 'sets'],
    ['séries 0', { sets: '0' }, 'sets'],
    ['séries 11', { sets: '11' }, 'sets'],
    ['séries com letra', { sets: '3a' }, 'sets'],
    ['repetições 12 a 8', { repsMin: '12', repsMax: '8' }, 'reps'],
    ['repetição máxima vazia', { repsMax: '' }, 'reps'],
    ['repetições acima de 100', { repsMax: '101' }, 'reps'],
    ['descanso acima de 30 min', { restSeconds: '1801' }, 'restSeconds'],
    ['descanso negativo', { restSeconds: '-5' }, 'restSeconds'],
  ] as const)('TRN-07: %s dá a mensagem do campo', (_, change, key) => {
    const result = parse({ ...repsOnly, ...change });
    expect(result).toEqual({ ok: false, errors: { [key]: PRESCRIPTION_MESSAGES[key] } });
  });

  it.each([
    ['2,5', 2.5],
    ['2.5', 2.5],
    ['0', 0],
    ['1000', 1000],
    ['', null],
  ])('TRN-07: carga "%s" vale %p', (text, kg) => {
    const form = { ...toggleControl(repsOnly, 'load', true, 'total'), loadKg: text };
    expect(parse(form)).toMatchObject({ ok: true, prescription: { loadKg: kg } });
  });

  it.each(['2,555', '1000,5', '2.555', 'dez', '-1'])('TRN-07: carga "%s" é recusada', (text) => {
    const form = { ...toggleControl(repsOnly, 'load', true, 'total'), loadKg: text };
    expect(parse(form)).toEqual({ ok: false, errors: { loadKg: PRESCRIPTION_MESSAGES.loadKg } });
  });

  it('TRN-07: tempo acima de 4 h é recusado', () => {
    const form = { ...toggleControl(repsOnly, 'time', true, 'total'), secondsMax: '14401' };
    expect(parse(form)).toEqual({ ok: false, errors: { seconds: PRESCRIPTION_MESSAGES.seconds } });
  });
});
