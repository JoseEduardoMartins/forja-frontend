import { validateSet, type SetValues } from './set-validation';

// Os mesmos casos do pgTAP (be/supabase/tests/010_controls.test.sql), agora no domínio.
const pushUp = { tracksReps: true, tracksTime: false, tracksLoad: false };
const plank = { tracksReps: true, tracksTime: true, tracksLoad: false };
const bench = { tracksReps: true, tracksTime: false, tracksLoad: true };

const values = (
  reps: number | null,
  durationS: number | null,
  loadKg: number | null,
): SetValues => ({
  reps,
  durationS,
  loadKg,
});
const fields = (issues: ReturnType<typeof validateSet>) => issues.map((i) => [i.field, i.code]);

describe('validação da série registrada', () => {
  it.each([
    ['flexão aceita repetições', pushUp, values(10, null, null), []],
    ['flexão recusa carga', pushUp, values(10, null, 20), [['loadKg', 'not_tracked']]],
    ['flexão recusa tempo', pushUp, values(10, 30, null), [['durationS', 'not_tracked']]],
    ['prancha aceita repetições e tempo', plank, values(4, 20, null), []],
    ['prancha recusa carga, mesmo 0 kg', plank, values(4, 20, 0), [['loadKg', 'not_tracked']]],
    ['supino aceita repetições e carga', bench, values(8, null, 40), []],
    ['supino recusa tempo', bench, values(8, 45, 40), [['durationS', 'not_tracked']]],
    [
      'série pode ficar sem um valor ligado ainda não preenchido',
      bench,
      values(null, null, 40),
      [],
    ],
  ])('CTL-11: %s', (_title, controls, v, expected) => {
    expect(fields(validateSet(controls, v))).toEqual(expected);
  });

  it('CTL-11: aponta cada controle desligado preenchido, com a mensagem em português', () => {
    const issues = validateSet(pushUp, values(10, 30, 20));
    expect(issues).toEqual([
      {
        field: 'durationS',
        code: 'not_tracked',
        message: 'Tempo não é registrado neste exercício.',
      },
      { field: 'loadKg', code: 'not_tracked', message: 'Carga não é registrada neste exercício.' },
    ]);
  });

  it.each([
    ['repetições negativas', values(-1, null, 40), 'reps'],
    ['carga negativa', values(8, null, -5), 'loadKg'],
  ])('CTL-09: %s são recusadas na série', (_title, v, field) => {
    expect(fields(validateSet(bench, v))).toEqual([[field, 'invalid']]);
  });

  it('CTL-09: tempo negativo é recusado na série', () => {
    expect(fields(validateSet(plank, values(4, -20, null)))).toEqual([['durationS', 'invalid']]);
  });

  it('CTL-09: zero é aceito em controle ligado', () => {
    expect(
      validateSet({ tracksReps: true, tracksTime: true, tracksLoad: true }, values(0, 0, 0)),
    ).toEqual([]);
  });

  // Limites das colunas de session_sets: o app não grava o que o servidor recusaria.
  it.each([
    ['repetições acima de 1.000', values(1001, null, null), 'reps'],
    ['repetições fracionadas', values(8.5, null, null), 'reps'],
    ['tempo acima de 86.400 s', values(null, 86_401, null), 'durationS'],
    ['tempo fracionado', values(null, 20.5, null), 'durationS'],
    ['carga acima de 1.000 kg', values(null, null, 1000.01), 'loadKg'],
    ['carga com três casas decimais', values(null, null, 42.125), 'loadKg'],
    ['valor que não é número', values(Number.NaN, null, null), 'reps'],
    ['valor infinito', values(null, null, Number.POSITIVE_INFINITY), 'loadKg'],
  ])('CTL-09: %s é recusado', (_title, v, field) => {
    const all = { tracksReps: true, tracksTime: true, tracksLoad: true };
    expect(fields(validateSet(all, v))).toEqual([[field, 'invalid']]);
  });

  it.each([
    ['1.000 repetições', values(1000, null, null)],
    ['86.400 s', values(null, 86_400, null)],
    ['1.000 kg', values(null, null, 1000)],
    ['42,25 kg', values(null, null, 42.25)],
    ['2,5 kg', values(null, null, 2.5)],
  ])('CTL-09: %s ficam dentro do limite', (_title, v) => {
    expect(validateSet({ tracksReps: true, tracksTime: true, tracksLoad: true }, v)).toEqual([]);
  });
});
