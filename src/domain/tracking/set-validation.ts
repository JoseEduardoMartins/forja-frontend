import type { WorkoutControls } from '../controls/schema';

/** Os valores de uma série registrada, como em `session_sets`. Vazio é `null`. */
export type SetValues = {
  reps: number | null;
  durationS: number | null;
  loadKg: number | null;
};

export type SetField = keyof SetValues;

/** `not_tracked`: o controle está desligado na prescrição; `invalid`: fora dos limites. */
export type SetIssue = { field: SetField; code: 'not_tracked' | 'invalid'; message: string };

/** Os mesmos limites das colunas de `session_sets` no Postgres, para a série nunca ser recusada. */
export const SET_LIMITS = {
  reps: { max: 1000, decimals: 0 },
  durationS: { max: 86_400, decimals: 0 },
  loadKg: { max: 1000, decimals: 2 },
} as const;

const TRACKED: Record<
  SetField,
  keyof Pick<WorkoutControls, 'tracksReps' | 'tracksTime' | 'tracksLoad'>
> = { reps: 'tracksReps', durationS: 'tracksTime', loadKg: 'tracksLoad' };

const NOT_TRACKED: Record<SetField, string> = {
  reps: 'Repetições não são registradas neste exercício.',
  durationS: 'Tempo não é registrado neste exercício.',
  loadKg: 'Carga não é registrada neste exercício.',
};

const INVALID: Record<SetField, string> = {
  reps: 'Informe as repetições como um número inteiro de 0 a 1.000.',
  durationS: 'Informe o tempo em segundos, de 0 a 86.400.',
  loadKg: 'Informe a carga de 0 a 1.000 kg, com até duas casas decimais.',
};

function withinLimits(field: SetField, value: number): boolean {
  const { max, decimals } = SET_LIMITS[field];
  if (!Number.isFinite(value) || value < 0 || value > max) return false;
  const scaled = value * 10 ** decimals;
  return Math.abs(scaled - Math.round(scaled)) < 1e-9;
}

/**
 * Confere uma série contra a cópia da prescrição da sessão (CTL-11), como o banco faz: valor de
 * controle desligado é recusado, mesmo 0 (CTL-02); valor ligado pode ficar vazio enquanto a série
 * não foi preenchida; nada negativo (CTL-09). Devolve os problemas; lista vazia é série válida.
 */
export function validateSet(
  controls: Pick<WorkoutControls, 'tracksReps' | 'tracksTime' | 'tracksLoad'>,
  values: SetValues,
): SetIssue[] {
  const issues: SetIssue[] = [];
  for (const field of Object.keys(TRACKED) as SetField[]) {
    const value = values[field];
    if (value === null) continue;
    if (!controls[TRACKED[field]]) {
      issues.push({ field, code: 'not_tracked', message: NOT_TRACKED[field] });
    } else if (!withinLimits(field, value)) {
      issues.push({ field, code: 'invalid', message: INVALID[field] });
    }
  }
  return issues;
}
