import * as fc from 'fast-check';

import { buildPrescription, domainCatalog, exerciseBySlug } from '../../../tests/builders/domain';
import { environmentFor } from '../../../tests/builders/progression';
import { loadSource, type LoadSource } from '../environment/loads';
import { adjustOptions, adjustSuggestion, suggestionFit, type AdjustOptions } from './adjust';
import { applySuggestion, type PlanItem } from './apply';
import { PROGRESSION_VERSION } from './config';
import type { ProgressionSuggestion } from './types';

const suggestion = (overrides: Partial<ProgressionSuggestion> = {}): ProgressionSuggestion => ({
  action: 'increase',
  variable: 'load',
  currentValue: 40,
  suggestedValue: 42.5,
  suggestedExerciseId: null,
  reasonCode: 'all_at_max',
  goal: { variable: 'reps', value: 8 },
  message: 'Você completou 12 repetições em todas as séries. Tente 42,5 kg no próximo treino.',
  algorithmVersion: PROGRESSION_VERSION,
  ...overrides,
});

const bench = exerciseBySlug('barbell-bench-press');
const sourceWith = (load: Parameters<typeof environmentFor>[1]): LoadSource =>
  loadSource(bench, environmentFor(bench, load), domainCatalog)!;

const accepted = (s: ProgressionSuggestion, value: number, options: AdjustOptions) => {
  const result = adjustSuggestion(s, value, options);
  if (typeof result === 'string') throw new Error(result);
  return result;
};

describe('"Ajustar valor" (decisão 134)', () => {
  it('PRO-45: com lista de pesos, só os da lista até o máximo', () => {
    const options = adjustOptions(
      suggestion(),
      sourceWith({ availableLoadsKg: [40, 42, 44, 50, 60], maxLoadKg: 50 }),
    )!;
    expect(options).toEqual({ variable: 'load', kind: 'list', values: [40, 42, 44, 50] });
    expect(accepted(suggestion(), 44, options).suggestedValue).toBe(44);
    expect(adjustSuggestion(suggestion(), 43, options)).toBe(
      'Escolha um dos pesos que existem neste ambiente.',
    );
    expect(adjustSuggestion(suggestion(), 60, options)).toBe(
      'Escolha um dos pesos que existem neste ambiente.',
    );
  });

  it('PRO-45: sem lista, de 0 até o máximo, no passo do ambiente', () => {
    const options = adjustOptions(suggestion(), sourceWith({ loadStepKg: 2.5, maxLoadKg: 80 }))!;
    expect(options).toEqual({ variable: 'load', kind: 'range', min: 0, max: 80, stepKg: 2.5 });
    expect(accepted(suggestion(), 45, options).suggestedValue).toBe(45);
    expect(accepted(suggestion(), 0, options).suggestedValue).toBe(0);
    expect(adjustSuggestion(suggestion(), 41, options)).toBe('Use múltiplos de 2,5 kg.');
    expect(adjustSuggestion(suggestion(), 82.5, options)).toBe(
      'Escolha um valor entre 0 kg e 80 kg.',
    );
    expect(adjustSuggestion(suggestion(), 40.125, options)).toBe(
      'Use no máximo duas casas decimais.',
    );
    expect(adjustSuggestion(suggestion(), Number.NaN, options)).toBe('Informe um número.');
  });

  it('PRO-45: sem passo nem máximo informados, qualquer carga até o limite do treino', () => {
    const options = adjustOptions(suggestion(), null)!;
    expect(options).toEqual({ variable: 'load', kind: 'range', min: 0, max: 1000, stepKg: null });
    expect(accepted(suggestion(), 41.25, options).suggestedValue).toBe(41.25);
  });

  it.each([
    ['reps', 'repetições', 1, 100],
    ['time', 'tempo', 1, 14400],
  ] as const)(
    'PRO-45: %s aceita inteiros de %s nos limites do treino',
    (variable, _name, min, max) => {
      const s = suggestion({ variable, currentValue: 12, suggestedValue: 14 });
      const options = adjustOptions(s, null)!;
      expect(options).toEqual({ variable, kind: 'range', min, max, stepKg: null });
      expect(accepted(s, 16, options).suggestedValue).toBe(16);
      expect(adjustSuggestion(s, 12.5, options)).toBe('Use um número inteiro.');
      expect(adjustSuggestion(s, 0, options)).toMatch(/^Escolha um valor entre/);
      expect(adjustSuggestion(s, max + 1, options)).toMatch(/^Escolha um valor entre/);
    },
  );

  it.each([
    ['manter', suggestion({ action: 'maintain', variable: null, suggestedValue: null })],
    ['manter, mesmo com variável e valores', suggestion({ action: 'maintain' })],
    ['trocar por dor', suggestion({ action: 'swap', variable: null, suggestedValue: null })],
    [
      'variação',
      suggestion({
        action: 'harder_variation',
        variable: null,
        suggestedValue: null,
        suggestedExerciseId: 'x',
      }),
    ],
  ])('PRO-45: %s não tem "Ajustar valor"', (_name, s) => {
    expect(adjustOptions(s, sourceWith({ loadStepKg: 2.5 }))).toBeNull();
  });

  it('PRO-30, PRO-45: o valor ajustado aplicado duas vezes dá o mesmo treino', () => {
    const options = adjustOptions(suggestion(), sourceWith({ loadStepKg: 2.5 }))!;
    const adjusted = accepted(suggestion(), 45, options);
    const profile = { goal: 'hypertrophy', level: 'intermediate', age: 30 } as const;
    const item: PlanItem = {
      exerciseId: bench.id,
      prescription: buildPrescription({ loadKg: 40, loadMode: 'total' }),
    };
    const once = applySuggestion(item, adjusted, domainCatalog, profile);
    expect(once.prescription.loadKg).toBe(45);
    expect(applySuggestion(once, adjusted, domainCatalog, profile)).toEqual(once);
  });

  it('PRO-45: carga aceita sempre existe no ambiente e respeita o máximo (propriedade)', () => {
    return fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 400 }), { minLength: 1, maxLength: 12 }),
        fc.option(fc.integer({ min: 0, max: 400 })),
        fc.double({ min: -10, max: 500, noNaN: true }),
        (halfKg, max, value) => {
          const loads = halfKg.map((n) => n / 2);
          const options = adjustOptions(
            suggestion(),
            sourceWith({ availableLoadsKg: loads, maxLoadKg: max === null ? null : max / 2 }),
          )!;
          const pick = options.kind === 'list' ? (options.values[0] ?? value) : value;
          for (const candidate of [value, pick]) {
            const result = adjustSuggestion(suggestion(), candidate, options);
            if (typeof result === 'string') continue;
            expect(loads).toContain(result.suggestedValue);
            if (max !== null) expect(result.suggestedValue!).toBeLessThanOrEqual(max / 2);
          }
        },
      ),
    );
  });
});

describe('a sugestão ainda cabe no treino (decisão 133)', () => {
  const at = (loadKg: number | null, exerciseId = bench.id): PlanItem => ({
    exerciseId,
    prescription: buildPrescription({ loadKg, loadMode: loadKg === null ? null : 'total' }),
  });

  it.each([
    ['o treino está como quando a sugestão nasceu', at(40), 'applies'],
    ['já está com o valor sugerido (aceita em outro aparelho)', at(42.5), 'already_applied'],
    ['a carga mudou para outro valor', at(41), 'stale'],
    ['a carga foi desligada', at(null), 'stale'],
    ['o exercício foi trocado', at(40, 'other'), 'stale'],
    ['o exercício saiu do treino', null, 'stale'],
  ] as const)('decisão 133: %s', (_name, item, fit) => {
    expect(suggestionFit(suggestion(), bench.id, item)).toBe(fit);
  });

  it('PRO-52: aumento sem variável (dado inválido vindo de fora) fica velho (decisão 133)', () => {
    expect(suggestionFit(suggestion({ variable: null }), bench.id, at(40))).toBe('stale');
  });

  it('PRO-52: repetições e tempo comparam o máximo da faixa (decisão 133)', () => {
    const reps = suggestion({ variable: 'reps', currentValue: 12, suggestedValue: 14 });
    const withReps = (max: number): PlanItem => ({
      exerciseId: bench.id,
      prescription: buildPrescription({ reps: { min: max - 4, max } }),
    });
    expect(suggestionFit(reps, bench.id, withReps(12))).toBe('applies');
    expect(suggestionFit(reps, bench.id, withReps(14))).toBe('already_applied');
    expect(suggestionFit(reps, bench.id, withReps(10))).toBe('stale');
    const time = suggestion({ variable: 'time', currentValue: 45, suggestedValue: 50 });
    const plank: PlanItem = {
      exerciseId: bench.id,
      prescription: buildPrescription({ reps: null, seconds: { min: 30, max: 45 } }),
    };
    expect(suggestionFit(time, bench.id, plank)).toBe('applies');
    expect(suggestionFit(time, bench.id, withReps(45))).toBe('stale');
  });

  it('PRO-52: variação já aplicada, ainda aplicável ou com outro exercício no lugar (decisão 133)', () => {
    const variation = suggestion({
      action: 'harder_variation',
      variable: null,
      currentValue: null,
      suggestedValue: null,
      suggestedExerciseId: 'harder',
    });
    expect(suggestionFit(variation, bench.id, at(40))).toBe('applies');
    expect(suggestionFit(variation, bench.id, at(40, 'harder'))).toBe('already_applied');
    expect(suggestionFit(variation, bench.id, at(40, 'other'))).toBe('stale');
  });

  it('PRO-52: manter e trocar por dor só conferem o exercício (decisão 133)', () => {
    const keep = suggestion({ action: 'maintain', variable: null, suggestedValue: null });
    expect(suggestionFit(keep, bench.id, at(41))).toBe('applies');
    expect(suggestionFit(keep, bench.id, at(41, 'other'))).toBe('stale');
  });
});
