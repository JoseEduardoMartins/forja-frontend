import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { WorkoutControls } from '@/domain/controls/schema';
import { formatDecimal, parseDecimal } from '@/domain/onboarding/validate';
import { formatClock, formatDuration } from '@/domain/tracking/format';
import {
  SET_LIMITS,
  validateSet,
  type SetField,
  type SetValues,
} from '@/domain/tracking/set-validation';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text, TextField } from '@/ui';

import { workReading, type SessionTimers } from './timers';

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

function fieldLabel(field: SetField, controls: WorkoutControls): string {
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

const MISSING: Record<SetField, string> = {
  reps: 'Preencha as repetições.',
  durationS: 'Preencha o tempo.',
  loadKg: 'Preencha a carga.',
};

export type SetEditorProps = {
  sessionExerciseId: string;
  setNumber: number;
  controls: WorkoutControls;
  /** Os campos já preenchidos (decisão 112). */
  initial: SetValues;
  timers: SessionTimers;
  onRecord(values: SetValues, options: { warmup: boolean }): void;
};

/**
 * Os campos da série: só os dos controles ligados (EXE-01), com botões grandes de menos e mais, e
 * o cronômetro do exercício de tempo ou o contador das repetições com tempo (decisão 113).
 */
export function SetEditor({
  sessionExerciseId,
  setNumber,
  controls,
  initial,
  timers,
  onRecord,
}: SetEditorProps) {
  const [texts, setTexts] = useState<Texts>(() => toTexts(initial));
  const [error, setError] = useState<string | null>(null);
  const fields = (Object.keys(TRACKS) as SetField[]).filter((f) => controls[TRACKS[f]]);
  const timeOnly = controls.tracksTime && !controls.tracksReps;
  const repsAndTime = controls.tracksTime && controls.tracksReps;
  const work =
    timers.work?.sessionExerciseId === sessionExerciseId && timers.work.setNumber === setNumber
      ? timers.work
      : null;
  const reading = work ? workReading(work, timers.nowMs) : null;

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

  const record = (warmup: boolean, override?: Partial<SetValues>) => {
    const values = read(override);
    if (values) onRecord(values, { warmup });
  };

  // O cronômetro que chega a zero vibra e grava a meta preenchida (decisão 113). O aviso vem de
  // um temporizador marcado para o horário de término; os campos ficam travados enquanto corre.
  const { timers: clock } = useLocalData();
  const countdownLeftMs =
    reading?.kind === 'countdown' && reading.running ? reading.remainingMs : null;
  useEffect(() => {
    if (countdownLeftMs === null) return;
    const handle = clock.setTimeout(() => {
      timers.vibrate();
      record(false);
    }, countdownLeftMs);
    return () => clock.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remarca só quando o cronômetro muda
  }, [work]);

  const step = (field: SetField, direction: 1 | -1) => {
    const current = parseDecimal(texts[field], SET_LIMITS[field].decimals) ?? 0;
    const next = Math.min(SET_LIMITS[field].max, Math.max(0, current + direction * STEP[field]));
    setTexts({ ...texts, [field]: formatDecimal(Math.round(next * 100) / 100) });
    setError(null);
  };

  const filledSeconds = parseDecimal(texts.durationS, 0);

  return (
    <View className="gap-3" testID="set-editor">
      {fields.map((field) => {
        const label = fieldLabel(field, controls);
        return (
          <View key={field} className="flex-row items-end gap-2">
            <Button
              label="−"
              variant="secondary"
              accessibilityLabel={`Menos ${STEP_NAME[field](STEP[field])}`}
              onPress={() => step(field, -1)}
              disabled={work !== null}
              testID={`set-${field}-minus`}
            />
            <View className="flex-1">
              <TextField
                label={label}
                value={texts[field]}
                onChangeText={(text) => {
                  setTexts({ ...texts, [field]: text });
                  setError(null);
                }}
                keyboardType={field === 'loadKg' ? 'decimal-pad' : 'number-pad'}
                editable={work === null}
                testID={`set-${field}`}
              />
            </View>
            <Button
              label="+"
              variant="secondary"
              accessibilityLabel={`Mais ${STEP_NAME[field](STEP[field])}`}
              onPress={() => step(field, 1)}
              disabled={work !== null}
              testID={`set-${field}-plus`}
            />
          </View>
        );
      })}

      {work && reading && work.kind === 'countdown' && reading.kind === 'countdown' ? (
        <View className="items-center gap-2" testID="set-timer">
          <Text
            variant="title"
            accessibilityLabel={`Faltam ${formatDuration(reading.remainingS)}`}
            testID="set-timer-remaining"
          >
            {formatClock(reading.remainingS)}
          </Text>
          <Button
            label={reading.running ? 'Pausar' : 'Retomar'}
            variant="secondary"
            onPress={timers.toggleWork}
            testID="set-timer-toggle"
          />
          <Button
            label="Concluir agora"
            onPress={() => record(false, { durationS: reading.doneS })}
            testID="set-timer-done"
          />
        </View>
      ) : null}

      {work && reading && work.kind === 'reps' && reading.kind === 'reps' ? (
        <View className="items-center gap-2" testID="set-counter">
          <Text variant="title" testID="set-counter-reps">
            {reading.reps === 1 ? '1 repetição' : `${reading.reps} repetições`}
          </Text>
          <Text variant="caption">{`${formatClock(reading.elapsedS)} · uma a cada ${formatDuration(work.secondsPerRep)}`}</Text>
          <Button
            label={reading.running ? 'Pausar' : 'Retomar'}
            variant="secondary"
            onPress={timers.toggleWork}
            testID="set-counter-toggle"
          />
          <Button
            label="Concluir"
            onPress={() => record(false, { reps: reading.reps, durationS: work.secondsPerRep })}
            testID="set-counter-done"
          />
        </View>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="set-error">
          {error}
        </Text>
      ) : null}

      {work === null ? (
        <>
          {timeOnly ? (
            <Button
              label="Iniciar cronômetro"
              variant="secondary"
              onPress={() => {
                if (filledSeconds && filledSeconds > 0) {
                  setError(null);
                  timers.startCountdown(sessionExerciseId, setNumber, filledSeconds);
                } else setError(MISSING.durationS);
              }}
              testID="set-timer-start"
            />
          ) : null}
          {repsAndTime ? (
            <Button
              label="Iniciar contador"
              variant="secondary"
              onPress={() => {
                if (filledSeconds && filledSeconds > 0) {
                  setError(null);
                  timers.startReps(sessionExerciseId, setNumber, filledSeconds);
                } else setError(MISSING.durationS);
              }}
              testID="set-counter-start"
            />
          ) : null}
          <Button label="Concluir série" onPress={() => record(false)} testID="set-done" />
          <Button
            label="Série de aquecimento"
            variant="ghost"
            accessibilityHint="Grava como aquecimento, fora da contagem de séries."
            onPress={() => record(true)}
            testID="set-warmup"
          />
        </>
      ) : null}
    </View>
  );
}
