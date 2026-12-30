import { prescribe, type PrescriptionContext } from '../generator/prescription';
import type { Catalog, Prescription } from '../types';
import { rangeEndingAt } from './suggest';
import type { ProgressionSuggestion } from './types';

export type PlanItem = { exerciseId: string; prescription: Prescription };

/**
 * O treino depois de aceitar a sugestão. Os valores são absolutos: aplicar uma ou várias vezes dá
 * o mesmo resultado (PRO-30). "Ajustar valor" é a mesma sugestão com outro `suggestedValue`.
 * Variação aceita troca o exercício pela faixa inicial da nova, com as mesmas séries; o histórico
 * fica com o exercício anterior (continuação, 5). Manter e trocar por dor não mudam o treino.
 */
export function applySuggestion(
  item: PlanItem,
  suggestion: ProgressionSuggestion,
  catalog: Catalog,
  profile: Omit<PrescriptionContext, 'role'>,
): PlanItem {
  const p = item.prescription;
  const value = suggestion.suggestedValue;
  if (suggestion.action === 'harder_variation' || suggestion.action === 'easier_variation') {
    const next = catalog.exercises.find((e) => e.id === suggestion.suggestedExerciseId);
    if (!next) return item;
    const initial = prescribe(next, { ...profile, role: 'main' });
    return {
      exerciseId: next.id,
      prescription: { ...initial, sets: p.sets, loadKg: initial.loadKg },
    };
  }
  if ((suggestion.action !== 'increase' && suggestion.action !== 'decrease') || value === null) {
    return item;
  }
  if (suggestion.variable === 'load') return { ...item, prescription: { ...p, loadKg: value } };
  if (suggestion.variable === 'reps' && p.reps) {
    return { ...item, prescription: { ...p, reps: rangeEndingAt(p.reps, value) } };
  }
  if (suggestion.variable === 'time' && p.seconds) {
    return { ...item, prescription: { ...p, seconds: rangeEndingAt(p.seconds, value) } };
  }
  return item;
}
