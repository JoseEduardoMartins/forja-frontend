import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { SessionError, type SessionExercise } from '@/data/repositories/sessions';
import type { SwapResult } from '@/domain/generator/swap';
import { formatClock, formatDuration, formatPrescription } from '@/domain/tracking/format';
import { prefillSet } from '@/domain/tracking/prefill';
import type { SetValues } from '@/domain/tracking/set-validation';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text } from '@/ui';

import { proposeSessionSwap, sessionInput } from './exercises';
import { FinishPanel } from './FinishPanel';
import { remaining, SessionExerciseCard, valuesOf, workingSets } from './SessionExerciseCard';
import { SetEditor } from './SetEditor';
import { useSessionTimers } from './timers';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const toToday = () => (router.canGoBack() ? router.back() : router.replace('/'));

const nextSetNumber = (e: SessionExercise) =>
  e.sets.reduce((max, s) => Math.max(max, s.setNumber), 0) + 1;

const refusal = (e: unknown, fallback: string) =>
  e instanceof SessionError && e.code === 'finished'
    ? 'Este treino já terminou.'
    : e instanceof SessionError && e.code === 'invalid'
      ? e.message
      : fallback;

/**
 * A sessão em andamento: o treino copiado ao começar, com a série atual preenchida, os
 * cronômetros e o descanso entre as séries. Cada série é gravada ao concluir (EXE-02). Dá para
 * pular, trocar, ajustar e adicionar exercícios e corrigir séries (EXE-14); no fim, concluir ou
 * descartar (decisões 118 e 120).
 */
export function SessionScreen({ sessionId }: { sessionId: string }) {
  const { repositories, userId } = useLocalData();
  const timers = useSessionTimers(sessionId);
  const [error, setError] = useState<string | null>(null);
  const [swap, setSwap] = useState<{ id: string; result: SwapResult } | null>(null);
  const [, refresh] = useState(0);
  /** A última série gravada: o segundo toque de um toque duplo não grava nem descansa de novo. */
  const lastRecorded = useRef<string | null>(null);
  const session = repositories.sessions.get(sessionId);

  if (!session) {
    return (
      <Screen>
        <OfflineNotice />
        <EmptyState title="Treino não encontrado" description="Volte para Hoje." />
        <Button label="Voltar para Hoje" variant="secondary" onPress={toToday} />
      </Screen>
    );
  }
  const open = session.status === 'in_progress';
  const current = open ? session.exercises.find(remaining) : undefined;
  const where = (session.environmentSnapshot as { name?: string } | null)?.name ?? null;
  const anySkipped = session.exercises.some((e) => e.skipped);

  const catalogs = () => ({
    global: repositories.catalog.domainCatalog(),
    all: repositories.catalog.domainCatalog({ ownerId: userId, includeInactive: true }),
  });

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
      setError(refusal(e, 'Não foi possível gravar a série. Tente de novo.'));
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

  /** Uma mudança na sessão; recusada, a mensagem aparece no alto. */
  const change = (run: () => void, fallback: string) => {
    try {
      run();
      setError(null);
    } catch (e) {
      setError(refusal(e, fallback));
    }
    refresh((n) => n + 1);
  };

  const skip = (exercise: SessionExercise, skipped: boolean) =>
    change(() => {
      repositories.sessions.skipExercise(exercise.id, skipped);
      if (timers.work?.sessionExerciseId === exercise.id) timers.clearWork();
      // Pulado o último que faltava, o descanso não leva a mais nada (decisão 114).
      const after = repositories.sessions.get(sessionId);
      if (skipped && !(after?.exercises.some(remaining) ?? false)) timers.skipRest();
    }, 'Não foi possível pular o exercício. Tente de novo.');

  const propose = (exercise: SessionExercise, index: number) =>
    setSwap({
      id: exercise.id,
      result: proposeSessionSwap(repositories, session, index, catalogs()),
    });

  const swapPanel = (exercise: SessionExercise, index: number) => {
    const proposal = swap?.id === exercise.id ? swap.result : null;
    if (!proposal) return null;
    const nameOf = (id: string) =>
      catalogs().all.exercises.find((e) => e.id === id)?.name ?? 'Exercício';
    return (
      <View
        className="gap-2 rounded-xl border-2 border-primary p-3"
        accessibilityLiveRegion="polite"
        testID="session-swap"
      >
        {proposal.ok ? (
          <>
            <Text testID="session-swap-name">
              {`Trocar por ${nameOf(proposal.exercise.exerciseId)}?`}
            </Text>
            <Text variant="caption">{formatPrescription(proposal.exercise.prescription)}</Text>
            <Button
              label="Usar este"
              testID="session-swap-apply"
              onPress={() => {
                change(
                  () =>
                    repositories.sessions.swapExercise(
                      exercise.id,
                      sessionInput(proposal.exercise.exerciseId, proposal.exercise.prescription),
                    ),
                  'Não foi possível trocar o exercício. Tente de novo.',
                );
                setSwap(null);
              }}
            />
            <Button
              label="Sortear outro"
              variant="secondary"
              testID="session-swap-next"
              onPress={() => propose(exercise, index)}
            />
          </>
        ) : (
          <Text testID="session-swap-message">{proposal.message}</Text>
        )}
        <Button
          label="Cancelar"
          variant="ghost"
          testID="session-swap-cancel"
          onPress={() => setSwap(null)}
        />
      </View>
    );
  };

  return (
    <Screen>
      <OfflineNotice />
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
              accessibilityLabel="Pular o descanso"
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
          {anySkipped ? 'Não falta nada na vez: o resto foi pulado.' : 'Todas as séries feitas.'}
        </Text>
      ) : null}

      {session.exercises.map((exercise, i) => {
        const isCurrent = current?.id === exercise.id;
        const setNumber = nextSetNumber(exercise);
        const last = workingSets(exercise).at(-1);
        const previous =
          isCurrent && !last ? repositories.sessions.previousSet(exercise.exerciseId) : null;
        return (
          <SessionExerciseCard
            key={exercise.id}
            exercise={exercise}
            index={i}
            open={open}
            onSkip={(skipped) => skip(exercise, skipped)}
            onSwap={() => propose(exercise, i)}
            onAdjust={() => router.push(`/session-exercise/${exercise.id}`)}
            onEditSet={(set, values) => {
              try {
                repositories.sessions.editSet(set.id, values);
              } catch (e) {
                return refusal(e, 'Não foi possível corrigir a série. Tente de novo.');
              }
              refresh((n) => n + 1);
              return null;
            }}
            onEffort={(effort, hadPain) =>
              change(
                () => repositories.sessions.setEffort(exercise.id, effort, hadPain),
                'Não foi possível gravar. Tente de novo.',
              )
            }
            swapPanel={swapPanel(exercise, i)}
          >
            {isCurrent ? (
              <View className="gap-2 border-t border-border pt-3">
                <Text className="font-semibold" testID="session-current-set">
                  {`Série ${workingSets(exercise).length + 1} de ${exercise.prescription.sets}`}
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
          </SessionExerciseCard>
        );
      })}

      {open ? (
        <>
          <Button
            label="Adicionar exercício"
            variant="secondary"
            onPress={() => router.push(`/session-add/${session.id}`)}
            testID="session-add"
          />
          <FinishPanel
            session={session}
            onClosed={(how) => {
              // A sessão terminou: o descanso e o aviso pendente saem (decisão 114). Concluída, abre
              // o resumo; descartada, volta para Hoje (decisão 136).
              timers.skipRest();
              timers.clearWork();
              router.replace(how === 'completed' ? `/session-summary/${session.id}` : '/');
            }}
          />
        </>
      ) : null}
      <Button label="Voltar para Hoje" variant="ghost" onPress={toToday} testID="session-back" />
    </Screen>
  );
}
