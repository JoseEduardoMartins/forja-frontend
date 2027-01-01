import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { SessionError, type SessionExercise } from '@/data/repositories/sessions';
import { prefillSet } from '@/domain/tracking/prefill';
import {
  formatClock,
  formatDuration,
  formatPrescription,
  formatSet,
} from '@/domain/tracking/format';
import { prescriptionOf } from '@/domain/tracking/snapshot';
import type { SetValues } from '@/domain/tracking/set-validation';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text } from '@/ui';

import { SetEditor } from './SetEditor';
import { useSessionTimers } from './timers';

const toToday = () => (router.canGoBack() ? router.back() : router.replace('/'));

const workingSets = (e: SessionExercise) => e.sets.filter((s) => !s.isWarmup);
const remaining = (e: SessionExercise) => workingSets(e).length < e.prescription.sets;
const nextSetNumber = (e: SessionExercise) =>
  e.sets.reduce((max, s) => Math.max(max, s.setNumber), 0) + 1;
const valuesOf = (s: { reps: number | null; durationS: number | null; loadKg: number | null }) => ({
  reps: s.reps,
  durationS: s.durationS,
  loadKg: s.loadKg,
});

/**
 * A sessão em andamento: o treino copiado ao começar, com a série atual preenchida, os
 * cronômetros e o descanso entre as séries. Cada série é gravada ao concluir (EXE-02).
 */
export function SessionScreen({ sessionId }: { sessionId: string }) {
  const { repositories } = useLocalData();
  const timers = useSessionTimers(sessionId);
  const [error, setError] = useState<string | null>(null);
  const [, refresh] = useState(0);
  /** A última série gravada: o segundo toque de um toque duplo não grava nem descansa de novo. */
  const lastRecorded = useRef<string | null>(null);
  const session = repositories.sessions.get(sessionId);

  if (!session) {
    return (
      <Screen>
        <EmptyState title="Treino não encontrado" description="Volte para Hoje." />
        <Button label="Voltar para Hoje" variant="secondary" onPress={toToday} />
      </Screen>
    );
  }
  const open = session.status === 'in_progress';
  const current = open ? session.exercises.find(remaining) : undefined;
  const where = (session.environmentSnapshot as { name?: string } | null)?.name ?? null;

  const record = (
    exercise: SessionExercise,
    setNumber: number,
    values: SetValues,
    warmup: boolean,
  ) => {
    const key = `${exercise.id}:${setNumber}`;
    if (lastRecorded.current === key) return;
    try {
      repositories.sessions.recordSet(exercise.id, setNumber, values, { warmup });
    } catch (e) {
      setError(
        e instanceof SessionError && e.code === 'finished'
          ? 'Este treino já terminou.'
          : e instanceof SessionError && e.code === 'invalid'
            ? e.message
            : 'Não foi possível gravar a série. Tente de novo.',
      );
      return;
    }
    lastRecorded.current = key;
    setError(null);
    timers.clearWork();
    const after = repositories.sessions.get(sessionId);
    const more = after?.exercises.some(remaining) ?? false;
    // O descanso vem depois de toda série, menos a última do treino (decisão 114).
    if (more && exercise.prescription.restSeconds > 0) {
      timers.startRest(exercise.prescription.restSeconds);
    } else timers.skipRest();
    refresh((n) => n + 1);
  };

  return (
    <Screen scroll>
      <Text variant="title">{session.workoutNameSnapshot}</Text>
      {where ? <Text variant="caption" testID="session-environment">{`Em ${where}`}</Text> : null}
      {!open ? (
        <Text accessibilityRole="alert" testID="session-finished">
          Este treino já terminou.
        </Text>
      ) : null}

      {timers.rest ? (
        <View
          className="items-center gap-2 rounded-xl border border-border bg-surface p-4"
          testID="session-rest"
        >
          <Text variant="caption">Descanso</Text>
          <Text
            variant="title"
            accessibilityLabel={`Faltam ${formatDuration(timers.rest.remainingS)} de descanso`}
            testID="session-rest-remaining"
          >
            {formatClock(timers.rest.remainingS)}
          </Text>
          <View className="flex-row gap-2">
            <Button
              label="+15 s"
              variant="secondary"
              accessibilityLabel="Mais 15 segundos de descanso"
              onPress={() => timers.addRest(15)}
              testID="session-rest-add"
            />
            <Button
              label="Pular"
              variant="ghost"
              onPress={timers.skipRest}
              testID="session-rest-skip"
            />
          </View>
        </View>
      ) : null}
      {timers.restEnded ? (
        <Text accessibilityRole="alert" className="font-semibold" testID="session-rest-ended">
          Descanso encerrado. Hora da próxima série.
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="session-error">
          {error}
        </Text>
      ) : null}

      {session.exercises.length === 0 ? (
        <Text variant="muted">Nenhum exercício nesta sessão.</Text>
      ) : null}
      {open && session.exercises.length > 0 && !current ? (
        <Text accessibilityRole="alert" testID="session-all-done">
          Todas as séries feitas.
        </Text>
      ) : null}

      {session.exercises.map((exercise, i) => {
        const done = workingSets(exercise).length;
        const isCurrent = current?.id === exercise.id;
        const setNumber = nextSetNumber(exercise);
        const last = workingSets(exercise).at(-1);
        const previous = last ? null : repositories.sessions.previousSet(exercise.exerciseId);
        return (
          <View
            key={exercise.id}
            className="gap-2 rounded-xl border border-border bg-surface p-4"
            testID={`session-exercise-${i}`}
          >
            <Text variant="heading">{exercise.exerciseNameSnapshot}</Text>
            <Text>{formatPrescription(prescriptionOf(exercise.prescription))}</Text>
            <Text variant="caption" testID={`session-exercise-${i}-count`}>
              {`${done} de ${exercise.prescription.sets} séries`}
            </Text>
            {exercise.sets.map((set) => {
              const n = set.isWarmup
                ? null
                : workingSets(exercise).findIndex((s) => s.id === set.id) + 1;
              return (
                <Text key={set.id} testID={`session-set-${set.id}`}>
                  {`${n === null ? 'Aquecimento' : `Série ${n}`}: ${formatSet(
                    valuesOf(set),
                    exercise.prescription.loadMode,
                  )}`}
                </Text>
              );
            })}
            {isCurrent ? (
              <View className="gap-2 border-t border-border pt-3">
                <Text className="font-semibold" testID="session-current-set">
                  {`Série ${done + 1} de ${exercise.prescription.sets}`}
                </Text>
                <SetEditor
                  key={`${exercise.id}:${setNumber}`}
                  sessionExerciseId={exercise.id}
                  setNumber={setNumber}
                  controls={exercise.prescription}
                  initial={prefillSet(exercise.prescription, {
                    lastInSession: last ? valuesOf(last) : null,
                    previous,
                  })}
                  timers={timers}
                  onRecord={(values, { warmup }) => record(exercise, setNumber, values, warmup)}
                />
              </View>
            ) : null}
          </View>
        );
      })}
      <Button label="Voltar para Hoje" variant="ghost" onPress={toToday} testID="session-back" />
    </Screen>
  );
}
