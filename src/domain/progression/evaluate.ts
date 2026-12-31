import type { Prescription } from '../types';
import { progressionConfig as config } from './config';
import type { RecentSession, SessionSet } from './types';

/** Repetições e tempo ligados ou não; carga ligada quando há `loadMode` (CTL-12). */
export const tracks = (p: Prescription) => ({
  reps: p.reps !== null,
  time: p.seconds !== null,
  load: p.loadMode !== null,
});

/** Mesmos controles e mesma carga: só essas sessões são comparadas (seção 7, PRO-26). */
export function sameControlsAndLoad(a: Prescription, b: Prescription): boolean {
  const ta = tracks(a);
  const tb = tracks(b);
  return ta.reps === tb.reps && ta.time === tb.time && ta.load === tb.load && a.loadKg === b.loadKg;
}

/**
 * Séries que contam: sem aquecimento (PRO-25), concluídas e com o valor de cada controle ligado.
 * Controles desligados são ignorados (PRO-42).
 */
export function workSets(session: RecentSession): SessionSet[] {
  const t = tracks(session.prescription);
  return session.sets.filter(
    (s) =>
      !s.isWarmup &&
      s.completedAt !== null &&
      (!t.reps || s.reps !== null) &&
      (!t.time || s.durationS !== null),
  );
}

export type SessionEvaluation = {
  planned: number;
  completed: SessionSet[];
  /** Menos da metade das séries previstas concluída (PRO-10, PRO-11). */
  insufficient: boolean;
  /** A maioria das séries concluídas abaixo do mínimo. */
  mostlyBelowMin: boolean;
  /** Todas as séries previstas concluídas no mínimo ou acima. */
  allAtLeastMin: boolean;
  /** Todas as séries previstas concluídas no máximo, com o extra pedido (PRO-12, PRO-20). */
  allAtMax: (extra?: { reps: number; seconds: number }) => boolean;
};

export function evaluateSession(session: RecentSession): SessionEvaluation {
  const p = session.prescription;
  const completed = workSets(session);
  const below = (s: SessionSet) =>
    (p.reps !== null && s.reps! < p.reps.min) ||
    (p.seconds !== null && s.durationS! < p.seconds.min);
  const allPlanned = completed.length >= p.sets;
  return {
    planned: p.sets,
    completed,
    insufficient: completed.length < p.sets * config.minCompletedRatio,
    mostlyBelowMin: completed.filter(below).length > completed.length * config.majorityRatio,
    allAtLeastMin: allPlanned && completed.every((s) => !below(s)),
    allAtMax: (extra = { reps: 0, seconds: 0 }) =>
      allPlanned &&
      completed.every(
        (s) =>
          (p.reps === null || s.reps! >= p.reps.max + extra.reps) &&
          (p.seconds === null || s.durationS! >= p.seconds.max + extra.seconds),
      ),
  };
}
