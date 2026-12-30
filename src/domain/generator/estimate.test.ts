import { buildPrescription } from '../../../tests/builders/domain';
import { exerciseSeconds, workoutSeconds } from './estimate';

describe('tempo estimado', () => {
  it('GER-11: 3 × 8–12 com 90 s de descanso: 360 s; com aquecimento, 660 s', () => {
    const p = buildPrescription({ sets: 3, reps: { min: 8, max: 12 }, restSeconds: 90 });
    expect(exerciseSeconds(p)).toBe(360);
    expect(workoutSeconds([p])).toBe(660);
  });

  it('GER-12: unilateral dobra a execução: 480 s; com aquecimento, 780 s', () => {
    const p = buildPrescription({
      sets: 3,
      reps: { min: 8, max: 12 },
      restSeconds: 90,
      isUnilateral: true,
    });
    expect(exerciseSeconds(p)).toBe(480);
    expect(workoutSeconds([p])).toBe(780);
  });

  it('GER-11: uma série não tem descanso entre séries', () => {
    const p = buildPrescription({
      sets: 1,
      reps: null,
      seconds: { min: 900, max: 900 },
      restSeconds: 60,
    });
    expect(exerciseSeconds(p)).toBe(960);
  });

  it('GER-11: o dia soma os exercícios ao aquecimento; sem exercícios, só o aquecimento', () => {
    const a = buildPrescription({ sets: 3, reps: { min: 8, max: 12 }, restSeconds: 90 });
    const b = buildPrescription({
      sets: 2,
      reps: null,
      seconds: { min: 30, max: 30 },
      restSeconds: 30,
    });
    // b: 2 × 30 + 1 × 30 + 60 = 150
    expect(workoutSeconds([a, b])).toBe(300 + 360 + 150);
    expect(workoutSeconds([])).toBe(300);
  });
});
