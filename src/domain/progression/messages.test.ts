import { buildPrescription, exerciseBySlug } from '../../../tests/builders/domain';
import {
  environmentFor,
  history,
  progressionOptions,
  session,
} from '../../../tests/builders/progression';
import type { Prescription } from '../types';
import { suggestProgression } from './suggest';
import type { RecentSession } from './types';

const bench = exerciseBySlug('barbell-bench-press');
const env = environmentFor(bench, { loadStepKg: 2.5 });
const plan = (o: Partial<Prescription> = {}) =>
  buildPrescription({ reps: { min: 8, max: 12 }, loadKg: 40, loadMode: 'total', ...o });
const message = (sessions: RecentSession[], p = plan()) =>
  suggestProgression(p, history(...sessions), progressionOptions(bench, env))!.message;

describe('motivo em texto', () => {
  it('PRO-41: o exemplo do documento', () => {
    expect(message([session(plan(), [12, 12, 12])])).toBe(
      'Você completou 12 repetições em todas as séries. Tente 42,5 kg no próximo treino, começando com 8 repetições.',
    );
  });

  it.each([
    ['dor', [session(plan(), [12, 12, 12], { hadPain: true })], 'Você sentiu dor neste exercício.'],
    ['dados insuficientes', [session(plan(), [12, null, null])], 'Menos da metade das séries'],
    [
      'pesado abaixo do mínimo',
      [session(plan(), [7, 7, 8], { effort: 'hard' })],
      'A maioria das séries ficou abaixo de 8 repetições e você achou pesado. Tente 37,5 kg',
    ],
    [
      'abaixo do mínimo duas vezes',
      [session(plan(), [7, 7, 8]), session(plan(), [7, 7, 8])],
      'abaixo de 8 repetições nos 2 últimos treinos',
    ],
    [
      'leve duas vezes',
      [
        session(plan(), [8, 8, 8], { effort: 'easy' }),
        session(plan(), [8, 8, 8], { effort: 'easy' }),
      ],
      'Você achou leve nos 2 últimos treinos. Tente 42,5 kg',
    ],
    ['manter', [session(plan(), [10, 10, 10])], 'tente chegar a 12 repetições em todas as séries'],
  ])('PRO-41: %s traz o motivo e o que fazer', (_, sessions, expected) => {
    expect(message(sessions as RecentSession[])).toContain(expected);
  });

  it('PRO-41: salto grande de carga explica o que falta', () => {
    const ten = plan({ loadKg: 10 });
    expect(message([session(ten, [12, 12, 12])], ten)).toBe(
      'Você completou 12 repetições em todas as séries. O próximo peso, 12,5 kg, é um salto grande: antes, tente 14 repetições em todas as séries.',
    );
  });

  it('PRO-41: tempo por extenso e faixa nova', () => {
    const plank = exerciseBySlug('plank');
    const p = buildPrescription({ reps: { min: 4, max: 4 }, seconds: { min: 20, max: 20 } });
    const text = suggestProgression(
      p,
      history(session(p, [4, 4, 4])),
      progressionOptions(plank, environmentFor(plank)),
    )!.message;
    expect(text).toBe(
      'Você completou 4 repetições de 20 s em todas as séries. Tente 25 s por repetição no próximo treino.',
    );
  });

  describe('faixa de repetições sem carga', () => {
    const pushUp = exerciseBySlug('push-up');
    const bodyweight = (reps: { min: number; max: number }) =>
      buildPrescription({ reps, seconds: null, loadKg: null, loadMode: null });
    const say = (p: Prescription, done: number[]) =>
      suggestProgression(
        p,
        history(session(p, done)),
        progressionOptions(pushUp, environmentFor(pushUp)),
      )!.message;

    it('PRO-41: faixa nova com mínimo e máximo, subindo 2 repetições (decisão 62)', () => {
      expect(say(bodyweight({ min: 8, max: 12 }), [12, 12, 12])).toContain(
        'Tente 10–14 repetições no próximo treino.',
      );
    });

    it('PRO-41: faixa de um valor só (10–10) vira um número, sem traço', () => {
      expect(say(bodyweight({ min: 10, max: 10 }), [10, 10, 10])).toContain(
        'Tente 12 repetições no próximo treino.',
      );
    });
  });
});
