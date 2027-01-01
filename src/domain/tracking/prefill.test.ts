import type { WorkoutControls } from '../controls/schema';
import { prefillSet } from './prefill';

const bench: WorkoutControls = {
  sets: 3,
  restSeconds: 90,
  tracksReps: true,
  tracksTime: false,
  tracksLoad: true,
  loadMode: 'total',
  repsMin: 8,
  repsMax: 12,
  durationMinS: null,
  durationMaxS: null,
  targetLoadKg: 40,
};
const plank: WorkoutControls = {
  ...bench,
  tracksTime: true,
  tracksLoad: false,
  loadMode: null,
  repsMin: 4,
  repsMax: 6,
  durationMinS: 20,
  durationMaxS: 30,
  targetLoadKg: null,
};

describe('campos preenchidos (decisão 112)', () => {
  it('EXE-11: sem nenhuma série, vem a meta: mínimo da faixa e carga-alvo', () => {
    expect(prefillSet(bench, {})).toEqual({ reps: 8, durationS: null, loadKg: 40 });
    expect(prefillSet(plank, {})).toEqual({ reps: 4, durationS: 20, loadKg: null });
    expect(prefillSet({ ...bench, targetLoadKg: null }, {})).toEqual({
      reps: 8,
      durationS: null,
      loadKg: null,
    });
  });

  it('EXE-11: a última série do exercício nesta sessão vem primeiro', () => {
    expect(
      prefillSet(bench, {
        lastInSession: { reps: 10, durationS: null, loadKg: 42.5 },
        previous: { controls: bench, values: { reps: 12, durationS: null, loadKg: 45 } },
      }),
    ).toEqual({ reps: 10, durationS: null, loadKg: 42.5 });
  });

  it('EXE-11: na primeira série, vem a última da sessão anterior com os mesmos controles', () => {
    expect(
      prefillSet(bench, {
        previous: { controls: bench, values: { reps: 12, durationS: null, loadKg: 45 } },
      }),
    ).toEqual({ reps: 12, durationS: null, loadKg: 45 });
  });

  it('EXE-11: sessão anterior com outros controles não conta; vem a meta', () => {
    expect(
      prefillSet(bench, {
        previous: {
          controls: { tracksReps: true, tracksTime: false, tracksLoad: false },
          values: { reps: 15, durationS: null, loadKg: null },
        },
      }),
    ).toEqual({ reps: 8, durationS: null, loadKg: 40 });
  });

  it('EXE-01: controle desligado fica vazio, mesmo com valor na série de origem', () => {
    const pushUp: WorkoutControls = {
      ...bench,
      tracksLoad: false,
      loadMode: null,
      targetLoadKg: null,
    };
    expect(prefillSet(pushUp, { lastInSession: { reps: 10, durationS: 30, loadKg: 20 } })).toEqual({
      reps: 10,
      durationS: null,
      loadKg: null,
    });
  });

  it('EXE-11: campo vazio na série de origem usa a meta; controle desligado fica vazio', () => {
    expect(prefillSet(bench, { lastInSession: { reps: 9, durationS: 30, loadKg: null } })).toEqual({
      reps: 9,
      durationS: null,
      loadKg: 40,
    });
  });
});
