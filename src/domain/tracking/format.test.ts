import { buildPrescription } from '../../../tests/builders/domain';
import { formatDuration, formatKg, formatPrescription } from './format';

const range = (min: number, max = min) => ({ min, max });

describe('texto dos controles', () => {
  it.each([
    // Os três exemplos dos documentos.
    [
      'carga + repetições',
      { reps: range(8, 12), loadKg: 40, loadMode: 'total' as const },
      '3 × 8–12, 40 kg',
    ],
    ['repetições + tempo', { reps: range(4), seconds: range(20) }, '3 × 4 repetições de 20 s'],
    ['cardio só tempo', { sets: 1, reps: null, seconds: range(900) }, '1 × 15 min'],
    // Demais combinações dos controles.
    ['só repetições', { reps: range(8, 12) }, '3 × 8–12'],
    ['só repetições, faixa de um valor', { reps: range(10) }, '3 × 10'],
    ['só tempo', { reps: null, seconds: range(30, 45) }, '3 × 30–45 s'],
    ['só tempo em minutos', { sets: 1, reps: null, seconds: range(600, 900) }, '1 × 10–15 min'],
    [
      'carga + tempo',
      { reps: null, seconds: range(30), loadKg: 16, loadMode: 'total' as const },
      '3 × 30 s, 16 kg',
    ],
    [
      'os três',
      { reps: range(4), seconds: range(20), loadKg: 42.5, loadMode: 'total' as const },
      '3 × 4 repetições de 20 s, 42,5 kg',
    ],
    [
      'repetições + tempo em faixa',
      { reps: range(3, 5), seconds: range(10, 20) },
      '3 × 3–5 repetições de 10–20 s',
    ],
    ['uma repetição', { reps: range(1), seconds: range(30) }, '3 × 1 repetição de 30 s'],
    [
      'halteres de cada lado',
      { reps: range(8, 12), loadKg: 12, loadMode: 'per_side' as const },
      '3 × 8–12, 12 kg de cada lado',
    ],
    [
      'assistência',
      { reps: range(8, 12), loadKg: 30, loadMode: 'assisted' as const },
      '3 × 8–12, assistência de 30 kg',
    ],
    [
      'carga somada ao corpo',
      { reps: range(6, 8), loadKg: 10, loadMode: 'added' as const },
      '3 × 6–8, +10 kg',
    ],
    [
      'carga ligada e ainda vazia (GER-22)',
      { reps: range(8, 12), loadKg: null, loadMode: 'total' as const },
      '3 × 8–12',
    ],
  ])('CTL-13: %s → %s', (_case, overrides, text) => {
    expect(formatPrescription(buildPrescription(overrides))).toBe(text);
  });
});

describe('unidades em pt-BR', () => {
  it.each([
    [42.5, '42,5 kg'],
    [40, '40 kg'],
    [2.25, '2,25 kg'],
    [0.5, '0,5 kg'],
  ])('DAT-03: %s kg → %s', (kg, text) => {
    expect(formatKg(kg)).toBe(text);
  });

  it.each([
    [0, '0 s'],
    [45, '45 s'],
    [60, '1 min'],
    [900, '15 min'],
    [990, '16 min 30 s'],
    [3900, '1 h 5 min'],
    [3605, '1 h 5 s'],
  ])('DAT-03: %s s → %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});
