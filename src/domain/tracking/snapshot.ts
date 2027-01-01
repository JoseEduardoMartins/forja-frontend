import { z } from 'zod';

import { workoutControlsSchema, type WorkoutControls } from '../controls/schema';
import type { EnvironmentEquipment, Prescription } from '../types';

/**
 * De onde veio o exercício da sessão, para saber, no fim, o que pode ir para o plano (decisão 118):
 * do plano, da adaptação a outro lugar (nunca vai), trocado ou adicionado durante a sessão.
 */
export const SESSION_ORIGINS = ['plan', 'adapted', 'swapped', 'added'] as const;
export type SessionOrigin = (typeof SESSION_ORIGINS)[number];

/** A prescrição copiada para a sessão ao iniciar (decisão 110). */
export type SessionPrescription = WorkoutControls & {
  isUnilateral: boolean;
  origin: SessionOrigin;
};

/**
 * `prescription_snapshot` no formato que o banco confere (`private.is_valid_prescription`). As
 * chaves a mais (`is_unilateral`, `origin`, `skipped`) o banco guarda sem conferir. `skipped` só
 * entra quando o exercício foi pulado (EXE-14), para a cópia dos outros ficar como sempre foi.
 */
export function toSnapshot(p: SessionPrescription, skipped = false): Record<string, unknown> {
  return {
    sets: p.sets,
    rest_s: p.restSeconds,
    tracks_reps: p.tracksReps,
    tracks_time: p.tracksTime,
    tracks_load: p.tracksLoad,
    load_mode: p.loadMode,
    reps_min: p.repsMin,
    reps_max: p.repsMax,
    duration_min_s: p.durationMinS,
    duration_max_s: p.durationMaxS,
    target_load_kg: p.targetLoadKg,
    is_unilateral: p.isUnilateral,
    origin: p.origin,
    ...(skipped ? { skipped: true } : {}),
  };
}

/** Se o exercício foi pulado na sessão (EXE-14). Sem a chave, não foi. */
export function skippedOf(raw: unknown): boolean {
  return z.object({ skipped: z.boolean().optional() }).safeParse(raw).data?.skipped ?? false;
}

const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional().default(null);

const rawSnapshot = z.object({
  sets: z.number(),
  rest_s: nullable(z.number()),
  tracks_reps: z.boolean(),
  tracks_time: z.boolean(),
  tracks_load: z.boolean(),
  load_mode: nullable(z.string()),
  reps_min: nullable(z.number()),
  reps_max: nullable(z.number()),
  duration_min_s: nullable(z.number()),
  duration_max_s: nullable(z.number()),
  target_load_kg: nullable(z.number()),
  // Cópia de um aparelho que não gravava estes campos vale como do plano, sem ser unilateral.
  is_unilateral: z.boolean().optional().default(false),
  origin: z.enum(SESSION_ORIGINS).optional().default('plan'),
});

/** Lê a cópia; inválida (como o banco a recusaria) lança erro. */
export function fromSnapshot(raw: unknown): SessionPrescription {
  const s = rawSnapshot.parse(raw);
  const controls = workoutControlsSchema.parse({
    sets: s.sets,
    restSeconds: s.rest_s ?? 0,
    tracksReps: s.tracks_reps,
    tracksTime: s.tracks_time,
    tracksLoad: s.tracks_load,
    loadMode: s.load_mode,
    repsMin: s.reps_min,
    repsMax: s.reps_max,
    durationMinS: s.duration_min_s,
    durationMaxS: s.duration_max_s,
    targetLoadKg: s.target_load_kg,
  });
  return { ...controls, isUnilateral: s.is_unilateral, origin: s.origin };
}

export type SnapshotEquipment = {
  equipmentId: string;
  quantity: number;
  availableLoadsKg: number[] | null;
  loadStepKg: number | null;
  maxLoadKg: number | null;
  safetyConfirmedAt: string | null;
};

/** `environment_snapshot`: o nome e os equipamentos do ambiente ao iniciar (decisão 110). */
export function environmentSnapshot(
  name: string,
  equipment: readonly SnapshotEquipment[],
): Record<string, unknown> {
  return {
    name,
    equipment: equipment.map((e) => ({
      equipment_id: e.equipmentId,
      quantity: e.quantity,
      available_loads_kg: e.availableLoadsKg,
      load_step_kg: e.loadStepKg,
      max_load_kg: e.maxLoadKg,
      safety_confirmed_at: e.safetyConfirmedAt,
    })),
  };
}

const rawEnvironment = z.object({
  name: z.string(),
  equipment: z.array(
    z.object({
      equipment_id: z.string(),
      quantity: z.number(),
      available_loads_kg: nullable(z.array(z.number())),
      load_step_kg: nullable(z.number()),
      max_load_kg: nullable(z.number()),
      safety_confirmed_at: nullable(z.string()),
    }),
  ),
});

/**
 * O ambiente copiado ao iniciar, no formato do domínio, para trocar e adicionar exercícios no
 * ambiente da sessão (decisão 119). Sem cópia, ou com uma cópia que não se lê, `null`.
 */
export function environmentFromSnapshot(
  raw: unknown,
): { name: string; equipment: EnvironmentEquipment[] } | null {
  const parsed = rawEnvironment.safeParse(raw);
  if (!parsed.success) return null;
  return {
    name: parsed.data.name,
    equipment: parsed.data.equipment.map((e) => ({
      equipmentId: e.equipment_id,
      quantity: e.quantity,
      availableLoadsKg: e.available_loads_kg,
      loadStepKg: e.load_step_kg,
      maxLoadKg: e.max_load_kg,
      safetyConfirmed: e.safety_confirmed_at !== null,
    })),
  };
}

/** A cópia no formato da prescrição do domínio, para mostrar e estimar. */
export function prescriptionOf(p: SessionPrescription): Prescription {
  return {
    sets: p.sets,
    reps: p.tracksReps ? { min: p.repsMin!, max: p.repsMax! } : null,
    seconds: p.tracksTime ? { min: p.durationMinS!, max: p.durationMaxS! } : null,
    // Carga desligada já é vazia na cópia (workoutControlsSchema).
    loadKg: p.targetLoadKg,
    loadMode: p.loadMode,
    restSeconds: p.restSeconds,
    isUnilateral: p.isUnilateral,
  };
}
