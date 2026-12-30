import { buildPrescription } from '../../../tests/builders/domain';
import { setExecutionSeconds, totalExecutionSeconds } from './execution-time';

describe('tempo de execução', () => {
  it('CTL-03: repetições + tempo: o tempo é por repetição (3 × 4 × 20 s = 240 s)', () => {
    const p = buildPrescription({
      sets: 3,
      reps: { min: 4, max: 4 },
      seconds: { min: 20, max: 20 },
    });
    expect(setExecutionSeconds(p)).toBe(80);
    expect(totalExecutionSeconds(p)).toBe(240);
  });

  it('CTL-04: só tempo: o tempo é por série (3 × 40 s = 120 s)', () => {
    const p = buildPrescription({ sets: 3, reps: null, seconds: { min: 40, max: 40 } });
    expect(setExecutionSeconds(p)).toBe(40);
    expect(totalExecutionSeconds(p)).toBe(120);
  });

  it.each([
    ['só repetições, 4 s por repetição no ponto médio', { reps: { min: 8, max: 12 } }, 40],
    ['só tempo, ponto médio', { reps: null, seconds: { min: 30, max: 45 } }, 37.5],
    [
      'repetições + tempo, pontos médios',
      { reps: { min: 3, max: 5 }, seconds: { min: 10, max: 20 } },
      60,
    ],
    ['unilateral dobra', { reps: { min: 8, max: 12 }, isUnilateral: true }, 80],
  ])('CTL-03, CTL-04: %s', (_case, overrides, seconds) => {
    expect(setExecutionSeconds(buildPrescription(overrides))).toBe(seconds);
  });

  it('CTL-02: carga não muda o tempo (controle independente)', () => {
    expect(setExecutionSeconds(buildPrescription({ loadKg: 40, loadMode: 'total' }))).toBe(
      setExecutionSeconds(buildPrescription()),
    );
  });
});
