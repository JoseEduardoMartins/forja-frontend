import { buildPrescription } from '../../../tests/builders/domain';
import { workoutSeconds } from './estimate';
import { dayLimitSeconds, fitToTime } from './fit-time';
import type { ExerciseRole } from './types';

const entry = (role: ExerciseRole, sets = 3, isLocked = false) => ({
  role,
  isLocked,
  prescription: buildPrescription({ sets, reps: { min: 8, max: 12 }, restSeconds: 90 }),
});
// Cada exercício de 3 × 8–12 com 90 s: 3 × 40 + 2 × 90 + 60 = 360 s. Aquecimento: 300 s.
const seconds = (list: { prescription: ReturnType<typeof buildPrescription> }[]) =>
  workoutSeconds(list.map((e) => e.prescription));

describe('ajuste ao tempo', () => {
  it('GER-13: o limite é o tempo escolhido mais 10% (60 min: até 66 min)', () => {
    expect(dayLimitSeconds(60)).toBeCloseTo(66 * 60);
  });

  it('GER-14: tira os isoladores, de trás para a frente, antes de reduzir séries', () => {
    const day = [entry('main'), entry('isolation'), entry('main'), entry('isolation')];
    // 300 + 4 × 360 = 1740 s; com limite de 1100 s, sem os dois isoladores fica 1020 s.
    const { entries, trimmed } = fitToTime(day, 1100);
    expect(entries.map((e) => e.role)).toEqual(['main', 'main']);
    expect(entries.map((e) => e.prescription.sets)).toEqual([3, 3]);
    expect(trimmed).toBe(false);
  });

  it('GER-14: sem isoladores para tirar, reduz séries do exercício com mais séries', () => {
    const day = [entry('main', 3), entry('main', 4)];
    // 300 + 360 + 490 = 1150 s; o limite de 1000 s pede tirar 2 séries (130 s cada).
    const { entries } = fitToTime(day, 1000);
    expect(entries.map((e) => e.prescription.sets)).toEqual([3, 2]);
    expect(seconds(entries)).toBeLessThanOrEqual(1000);
  });

  it('GER-23: o cardio do emagrecimento sai junto com os isoladores (decisão 8)', () => {
    const day = [entry('main'), entry('isolation'), entry('cardio')];
    const { entries } = fitToTime(day, 1100);
    // 300 + 3 × 360 = 1380 s; o cardio, no fim, sai primeiro e basta: 1020 s.
    expect(entries.map((e) => e.role)).toEqual(['main', 'isolation']);
  });

  it('GER-13, GER-21: com tudo em 1 série e ainda acima, tira exercícios do fim, mas não o de equilíbrio (decisão 49)', () => {
    const day = [entry('main', 1), entry('main', 1), entry('balance', 1), entry('main', 1)];
    const { entries, trimmed } = fitToTime(day, 600);
    expect(trimmed).toBe(true);
    expect(entries.map((e) => e.role)).toContain('balance');
    expect(seconds(entries)).toBeLessThanOrEqual(600);
  });

  it('GER-15: exercício travado nunca sai nem perde séries', () => {
    const day = [entry('main', 3), entry('isolation', 3, true)];
    const { entries } = fitToTime(day, 700);
    expect(entries.find((e) => e.isLocked)).toMatchObject({
      role: 'isolation',
      isLocked: true,
      prescription: { sets: 3 },
    });
  });

  it('GER-14: não muda a lista recebida', () => {
    const day = [entry('main', 4), entry('isolation')];
    fitToTime(day, 500);
    expect(day.map((e) => e.prescription.sets)).toEqual([4, 3]);
  });
});
