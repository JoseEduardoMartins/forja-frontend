import { useEffect } from 'react';
import { View } from 'react-native';

import type { WorkoutControls } from '@/domain/controls/schema';
import { parseDecimal } from '@/domain/onboarding/validate';
import { formatClock, formatDuration } from '@/domain/tracking/format';
import type { SetValues } from '@/domain/tracking/set-validation';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

import { MISSING, SetFieldRows, useSetFields } from './set-fields';
import { workReading, type SessionTimers } from './timers';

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
  const fieldsState = useSetFields(controls, initial);
  const { texts, error, setError, read } = fieldsState;
  const timeOnly = controls.tracksTime && !controls.tracksReps;
  const repsAndTime = controls.tracksTime && controls.tracksReps;
  const work =
    timers.work?.sessionExerciseId === sessionExerciseId && timers.work.setNumber === setNumber
      ? timers.work
      : null;
  const reading = work ? workReading(work, timers.nowMs) : null;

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

  const filledSeconds = parseDecimal(texts.durationS, 0);

  return (
    <View className="gap-3" testID="set-editor">
      <SetFieldRows
        state={fieldsState}
        controls={controls}
        disabled={work !== null}
        testIDPrefix="set"
      />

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
