import { z } from 'zod';

import type { Exercise, Prescription } from '../types';

/** Limites iguais às constraints de `workout_exercises` no Postgres e no SQLite (CTL-08). */
export const CONTROL_LIMITS = {
  sets: { min: 1, max: 10 },
  reps: { min: 1, max: 100 },
  seconds: { min: 1, max: 14400 },
  loadKg: { min: 0, max: 1000 },
  restSeconds: { min: 0, max: 1800 },
} as const;

export const LOAD_MODES = ['total', 'per_side', 'added', 'assisted'] as const;

const int = (limits: { min: number; max: number }) =>
  z.number().int().min(limits.min).max(limits.max);

/**
 * Os controles de um exercício no treino, no formato das colunas. Repetições ou tempo precisam
 * estar ligados (CTL-01); controle desligado é `null`, nunca 0 (CTL-02); faixas obrigatórias com
 * o controle ligado e mínimo até o máximo (CTL-05, CTL-10); sem negativos (CTL-09); `load_mode`
 * só com a carga ligada (CTL-12). A meta de carga pode ficar vazia (CTL-10).
 */
export const workoutControlsSchema = z
  .object({
    sets: int(CONTROL_LIMITS.sets),
    restSeconds: int(CONTROL_LIMITS.restSeconds),
    tracksReps: z.boolean(),
    tracksTime: z.boolean(),
    tracksLoad: z.boolean(),
    loadMode: z.enum(LOAD_MODES).nullable(),
    repsMin: int(CONTROL_LIMITS.reps).nullable(),
    repsMax: int(CONTROL_LIMITS.reps).nullable(),
    durationMinS: int(CONTROL_LIMITS.seconds).nullable(),
    durationMaxS: int(CONTROL_LIMITS.seconds).nullable(),
    targetLoadKg: z
      .number()
      .min(CONTROL_LIMITS.loadKg.min)
      .max(CONTROL_LIMITS.loadKg.max)
      .nullable(),
  })
  .superRefine((c, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (!c.tracksReps && !c.tracksTime) fail('Ligue repetições ou tempo.');
    const range = (on: boolean, min: number | null, max: number | null, name: string) => {
      if (!on) {
        if (min !== null || max !== null) fail(`${name} desligado deve ficar vazio.`);
      } else if (min === null || max === null) fail(`Informe a faixa de ${name}.`);
      else if (min > max) fail(`O mínimo de ${name} não pode passar do máximo.`);
    };
    range(c.tracksReps, c.repsMin, c.repsMax, 'repetições');
    range(c.tracksTime, c.durationMinS, c.durationMaxS, 'tempo');
    if (c.tracksLoad && c.loadMode === null) fail('Escolha como a carga é contada.');
    if (!c.tracksLoad && (c.loadMode !== null || c.targetLoadKg !== null)) {
      fail('Carga desligada deve ficar vazia.');
    }
  });

export type WorkoutControls = z.infer<typeof workoutControlsSchema>;

/** A prescrição do domínio no formato das colunas, com os controles do exercício. */
export function controlsOf(
  exercise: Pick<Exercise, 'tracksReps' | 'tracksTime' | 'tracksLoad'>,
  p: Prescription,
): WorkoutControls {
  return {
    sets: p.sets,
    restSeconds: p.restSeconds,
    tracksReps: exercise.tracksReps,
    tracksTime: exercise.tracksTime,
    tracksLoad: exercise.tracksLoad,
    loadMode: exercise.tracksLoad ? p.loadMode : null,
    repsMin: p.reps?.min ?? null,
    repsMax: p.reps?.max ?? null,
    durationMinS: p.seconds?.min ?? null,
    durationMaxS: p.seconds?.max ?? null,
    targetLoadKg: exercise.tracksLoad ? p.loadKg : null,
  };
}
