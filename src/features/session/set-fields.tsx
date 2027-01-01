import { useState } from 'react';
import { View } from 'react-native';

import type { WorkoutControls } from '@/domain/controls/schema';
import { formatDecimal, parseDecimal } from '@/domain/onboarding/validate';
import {
  SET_LIMITS,
  validateSet,
  type SetField,
  type SetValues,
} from '@/domain/tracking/set-validation';
import { Button, TextField } from '@/ui';

type Texts = Record<SetField, string>;

const toTexts = (values: SetValues): Texts => ({
  reps: values.reps === null ? '' : String(values.reps),
  durationS: values.durationS === null ? '' : String(values.durationS),
  loadKg: values.loadKg === null ? '' : formatDecimal(values.loadKg),
});

const TRACKS: Record<
  SetField,
  keyof Pick<WorkoutControls, 'tracksReps' | 'tracksTime' | 'tracksLoad'>
> = { reps: 'tracksReps', durationS: 'tracksTime', loadKg: 'tracksLoad' };

const STEP: Record<SetField, number> = { reps: 1, durationS: 5, loadKg: 1 };

export function fieldLabel(field: SetField, controls: WorkoutControls): string {
  if (field === 'reps') return 'Repetições';
  if (field === 'durationS') {
    return controls.tracksReps ? 'Segundos por repetição' : 'Tempo (segundos)';
  }
  switch (controls.loadMode) {
    case 'per_side':
      return 'Carga de cada lado (kg)';
    case 'added':
      return 'Carga adicional (kg)';
    case 'assisted':
      return 'Assistência (kg)';
    default:
      return 'Carga (kg)';
  }
}

const STEP_NAME: Record<SetField, (n: number) => string> = {
  reps: (n) => (n === 1 ? '1 repetição' : `${n} repetições`),
  durationS: (n) => `${n} segundos`,
  loadKg: (n) => `${n} kg`,
};

export const MISSING: Record<SetField, string> = {
  reps: 'Preencha as repetições.',
  durationS: 'Preencha o tempo.',
  loadKg: 'Preencha a carga.',
};

/**
 * Os campos de uma série: só os dos controles ligados (EXE-01), com o texto digitado, os botões de
 * menos e mais e a conferência dos valores (CTL-11).
 */
export function useSetFields(controls: WorkoutControls, initial: SetValues) {
  const [texts, setTexts] = useState<Texts>(() => toTexts(initial));
  const [error, setError] = useState<string | null>(null);
  const fields = (Object.keys(TRACKS) as SetField[]).filter((f) => controls[TRACKS[f]]);

  /** Os valores digitados; `null` com a mensagem do primeiro campo inválido ou vazio. */
  const read = (override: Partial<SetValues> = {}): SetValues | null => {
    const values: SetValues = { reps: null, durationS: null, loadKg: null };
    for (const field of fields) {
      if (field in override) {
        values[field] = override[field] ?? null;
        continue;
      }
      const text = texts[field];
      if (text.trim() === '') {
        setError(MISSING[field]);
        return null;
      }
      const value = parseDecimal(text, SET_LIMITS[field].decimals);
      if (value === null) {
        setError(validateSet(controls, { ...values, [field]: Number.NaN })[0]!.message);
        return null;
      }
      values[field] = value;
    }
    const issue = validateSet(controls, values)[0];
    if (issue) {
      setError(issue.message);
      return null;
    }
    setError(null);
    return values;
  };

  const change = (field: SetField, text: string) => {
    setTexts((t) => ({ ...t, [field]: text }));
    setError(null);
  };

  const step = (field: SetField, direction: 1 | -1) => {
    const current = parseDecimal(texts[field], SET_LIMITS[field].decimals) ?? 0;
    const next = Math.min(SET_LIMITS[field].max, Math.max(0, current + direction * STEP[field]));
    change(field, formatDecimal(Math.round(next * 100) / 100));
  };

  return { texts, fields, error, setError, read, change, step };
}

export type SetFieldsState = ReturnType<typeof useSetFields>;

/** Os campos com os botões grandes de menos e mais, usáveis com uma mão. */
export function SetFieldRows({
  state,
  controls,
  disabled = false,
  testIDPrefix,
}: {
  state: SetFieldsState;
  controls: WorkoutControls;
  disabled?: boolean;
  testIDPrefix: string;
}) {
  return (
    <>
      {state.fields.map((field) => (
        <View key={field} className="flex-row items-end gap-2">
          <Button
            label="−"
            variant="secondary"
            accessibilityLabel={`Menos ${STEP_NAME[field](STEP[field])}`}
            onPress={() => state.step(field, -1)}
            disabled={disabled}
            testID={`${testIDPrefix}-${field}-minus`}
          />
          <View className="flex-1">
            <TextField
              label={fieldLabel(field, controls)}
              value={state.texts[field]}
              onChangeText={(text) => state.change(field, text)}
              keyboardType={field === 'loadKg' ? 'decimal-pad' : 'number-pad'}
              editable={!disabled}
              testID={`${testIDPrefix}-${field}`}
            />
          </View>
          <Button
            label="+"
            variant="secondary"
            accessibilityLabel={`Mais ${STEP_NAME[field](STEP[field])}`}
            onPress={() => state.step(field, 1)}
            disabled={disabled}
            testID={`${testIDPrefix}-${field}-plus`}
          />
        </View>
      ))}
    </>
  );
}
