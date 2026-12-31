import { buildPrescription, domainCatalog, exerciseBySlug } from '../../../tests/builders/domain';
import {
  environmentFor,
  history,
  progressionOptions,
  session,
} from '../../../tests/builders/progression';
import { prescribe } from '../generator/prescription';
import { applySuggestion, type PlanItem } from './apply';
import { suggestProgression } from './suggest';

const profile = { goal: 'hypertrophy', level: 'intermediate', age: 30 } as const;

describe('aplicar a sugestão aceita', () => {
  const bench = exerciseBySlug('barbell-bench-press');
  const plan = buildPrescription({ reps: { min: 8, max: 12 }, loadKg: 40, loadMode: 'total' });
  const item: PlanItem = { exerciseId: bench.id, prescription: plan };
  const suggestion = suggestProgression(
    plan,
    history(session(plan, [12, 12, 12])),
    progressionOptions(bench, environmentFor(bench, { loadStepKg: 2.5 })),
  )!;

  it('PRO-30: aplicar uma ou duas vezes dá o mesmo treino', () => {
    const once = applySuggestion(item, suggestion, domainCatalog, profile);
    expect(once.prescription.loadKg).toBe(42.5);
    expect(applySuggestion(once, suggestion, domainCatalog, profile)).toEqual(once);
  });

  it('PRO-45: "Ajustar valor" aplica o valor escolhido', () => {
    const adjusted = applySuggestion(
      item,
      { ...suggestion, suggestedValue: 41 },
      domainCatalog,
      profile,
    );
    expect(adjusted.prescription.loadKg).toBe(41);
  });

  it('PRO-29: manter e trocar por dor não mudam o treino', () => {
    for (const action of ['maintain', 'swap'] as const) {
      expect(applySuggestion(item, { ...suggestion, action }, domainCatalog, profile)).toEqual(
        item,
      );
    }
  });

  it('PRO-44: variação aceita troca o exercício pela faixa inicial da nova, com as mesmas séries', () => {
    const pushUp = exerciseBySlug('push-up');
    const feet = exerciseBySlug('feet-elevated-push-up');
    const current: PlanItem = {
      exerciseId: pushUp.id,
      prescription: buildPrescription({ sets: 4, reps: { min: 15, max: 20 } }),
    };
    const variation = {
      ...suggestion,
      action: 'harder_variation' as const,
      variable: null,
      currentValue: null,
      suggestedValue: null,
      suggestedExerciseId: feet.id,
    };
    const applied = applySuggestion(current, variation, domainCatalog, profile);
    expect(applied).toEqual({
      exerciseId: feet.id,
      prescription: { ...prescribe(feet, { ...profile, role: 'main' }), sets: 4 },
    });
    expect(applySuggestion(applied, variation, domainCatalog, profile)).toEqual(applied);
  });
});
