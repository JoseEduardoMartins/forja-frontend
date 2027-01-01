import type { Unavailability } from '../environment/availability';
import {
  UNAVAILABILITY_REASONS,
  type AdaptedWorkout,
  type SubstitutionTier,
  type WorkoutItem,
} from '../generator/adapt';
import type { Prescription } from '../types';

/**
 * O que acontece com cada exercício do dia ao trocar o ambiente (decisão 95), na ordem do treino:
 * fica (com a carga ajustada ao lugar), troca pelo substituto ou sai, sem substituto.
 */
export type DayChange =
  | {
      kind: 'kept' | 'replaced';
      fromExerciseId: string;
      exerciseId: string;
      prescription: Prescription;
      tier: SubstitutionTier | null;
      loadHint: string | null;
    }
  | { kind: 'removed'; fromExerciseId: string; exerciseId?: undefined; reason: Unavailability };

/**
 * Alinha a adaptação com os exercícios do dia. `adaptWorkout` devolve os mantidos e trocados na
 * ordem do treino e, à parte, os que saem; um exercício repetido no dia tem o mesmo destino na
 * mesma ordem, então o alinhamento é direto.
 */
export function dayChanges(items: readonly WorkoutItem[], adapted: AdaptedWorkout): DayChange[] {
  let e = 0;
  let o = 0;
  return items.map((item): DayChange => {
    const next = adapted.exercises[e];
    if (next && next.originalExerciseId === item.exerciseId) {
      e += 1;
      return {
        kind: next.status,
        fromExerciseId: item.exerciseId,
        exerciseId: next.exerciseId,
        prescription: next.prescription,
        tier: next.tier,
        loadHint: next.loadHint,
      };
    }
    const omitted = adapted.omitted[o];
    if (!omitted || omitted.exerciseId !== item.exerciseId) {
      throw new Error(`adaptação fora de ordem em ${item.exerciseId}`);
    }
    o += 1;
    return { kind: 'removed', fromExerciseId: item.exerciseId, reason: omitted.reason };
  });
}

/** Alguma troca ou saída para a pessoa confirmar? */
export function hasChanges(changes: readonly DayChange[]): boolean {
  return changes.some((c) => c.kind !== 'kept');
}

/** "Agachamento com barra → Agachamento livre"; "Puxada: falta equipamento e não há substituto…". */
export function describeChange(change: DayChange, nameOf: (id: string) => string): string {
  const from = nameOf(change.fromExerciseId);
  if (change.kind === 'removed') {
    return `${from}: ${UNAVAILABILITY_REASONS[change.reason]} e não há substituto neste lugar. Sai do treino.`;
  }
  return change.kind === 'kept' ? `${from} continua` : `${from} → ${nameOf(change.exerciseId)}`;
}
