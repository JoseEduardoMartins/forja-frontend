import { CONTROL_LIMITS } from '../controls/schema';
import type { LoadSource } from '../environment/loads';
import { formatDuration, formatKg, formatNumber } from '../tracking/format';
import type { Prescription } from '../types';
import type { PlanItem } from './apply';
import { progressionConfig as config } from './config';
import type { ProgressionSuggestion } from './types';

/**
 * Os valores que "Ajustar valor" aceita (decisão 134). Carga: os pesos do ambiente do treino até o
 * máximo (lista) ou, sem lista, de 0 até o máximo no passo informado. Repetições e tempo: inteiros
 * nos limites do treino. Manter, variação e troca por dor não têm ajuste.
 */
export type AdjustOptions =
  | { variable: 'load'; kind: 'list'; values: number[] }
  | { variable: 'load'; kind: 'range'; min: number; max: number; stepKg: number | null }
  | { variable: 'reps' | 'time'; kind: 'range'; min: number; max: number; stepKg: null };

const round = (kg: number) => Math.round(kg * config.loadPrecision);
const sameLoad = (a: number, b: number) => round(a) === round(b);

export function adjustOptions(
  suggestion: ProgressionSuggestion,
  source: LoadSource | null,
): AdjustOptions | null {
  if (suggestion.action !== 'increase' && suggestion.action !== 'decrease') return null;
  if (suggestion.variable === 'reps') return { variable: 'reps', ...integers(CONTROL_LIMITS.reps) };
  if (suggestion.variable === 'time') {
    return { variable: 'time', ...integers(CONTROL_LIMITS.seconds) };
  }
  if (suggestion.variable !== 'load') return null;
  const max = source?.maxKg ?? null;
  if (source?.availableLoadsKg) {
    const values = source.availableLoadsKg.filter((kg) => max === null || kg <= max);
    return { variable: 'load', kind: 'list', values };
  }
  return {
    variable: 'load',
    kind: 'range',
    min: CONTROL_LIMITS.loadKg.min,
    max: max ?? CONTROL_LIMITS.loadKg.max,
    stepKg: source?.stepKg ?? null,
  };
}

const integers = (limits: { min: number; max: number }) => ({
  kind: 'range' as const,
  min: limits.min,
  max: limits.max,
  stepKg: null,
});

const show = (options: AdjustOptions, value: number) =>
  options.variable === 'load'
    ? formatKg(value)
    : options.variable === 'time'
      ? formatDuration(value)
      : formatNumber(value);

/**
 * A sugestão com o valor escolhido (PRO-45), ou o motivo da recusa. O valor é absoluto, como o
 * sugerido: aceitar de novo não muda nada (PRO-30).
 */
export function adjustSuggestion(
  suggestion: ProgressionSuggestion,
  value: number,
  options: AdjustOptions,
): ProgressionSuggestion | string {
  if (!Number.isFinite(value)) return 'Informe um número.';
  if (options.variable === 'load') {
    if (round(value) / config.loadPrecision !== value) return 'Use no máximo duas casas decimais.';
    if (options.kind === 'list') {
      return options.values.includes(value)
        ? { ...suggestion, suggestedValue: value }
        : 'Escolha um dos pesos que existem neste ambiente.';
    }
  } else if (!Number.isInteger(value)) return 'Use um número inteiro.';
  if (value < options.min || value > options.max) {
    return `Escolha um valor entre ${show(options, options.min)} e ${show(options, options.max)}.`;
  }
  if (options.stepKg !== null && round(value) % round(options.stepKg) !== 0) {
    return `Use múltiplos de ${formatKg(options.stepKg)}.`;
  }
  return { ...suggestion, suggestedValue: value };
}

/** O valor do treino que a sugestão muda; `null` se o controle está desligado. */
function planValue(p: Prescription, variable: ProgressionSuggestion['variable']): number | null {
  if (variable === 'load') return p.loadMode === null ? null : p.loadKg;
  if (variable === 'reps') return p.reps?.max ?? null;
  if (variable === 'time') return p.seconds?.max ?? null;
  return null;
}

/**
 * A sugestão ainda cabe no treino (decisão 133)? `stale`: o exercício foi trocado ou removido, ou o
 * valor atual mudou. `already_applied`: o treino já está como a sugestão pede, por exemplo aceita
 * em outro aparelho (PRO-30). `exerciseId` é o exercício da sessão que gerou a sugestão.
 */
export function suggestionFit(
  suggestion: ProgressionSuggestion,
  exerciseId: string,
  item: PlanItem | null,
): 'applies' | 'already_applied' | 'stale' {
  if (item === null) return 'stale';
  const variation =
    suggestion.action === 'harder_variation' || suggestion.action === 'easier_variation';
  if (variation && item.exerciseId === suggestion.suggestedExerciseId) return 'already_applied';
  if (item.exerciseId !== exerciseId) return 'stale';
  if (suggestion.action !== 'increase' && suggestion.action !== 'decrease') return 'applies';
  const current = planValue(item.prescription, suggestion.variable);
  if (current === null || suggestion.suggestedValue === null) return 'stale';
  if (sameLoad(current, suggestion.suggestedValue)) return 'already_applied';
  if (suggestion.currentValue !== null && sameLoad(current, suggestion.currentValue)) {
    return 'applies';
  }
  return 'stale';
}
