import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';

import { rowPrescription, type WorkoutExercise } from '@/data/repositories/plans';
import type { SwapResult } from '@/domain/generator/swap';
import { generationGate } from '@/domain/profile/screening';
import { formatDuration, formatPrescription } from '@/domain/tracking/format';
import { improvisedInUse, improvisedWarning } from '@/domain/workout/items';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Screen, Text } from '@/ui';

import { environmentNames } from './actions';
import { ExerciseCard } from './ExerciseCard';
import { StartPlanCard } from './StartPlanCard';
import { proposeSwap } from './swap';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

/** Quanto tempo "Desfazer" fica na tela depois de remover (decisão 87). */
export const UNDO_MS = 10_000;

const openCatalog = (
  <Button
    label="Ver catálogo de exercícios"
    variant="secondary"
    testID="open-catalog"
    onPress={() => router.push('/catalog')}
  />
);

type Removed = { row: WorkoutExercise; name: string };
type Swap = {
  rowId: string;
  dayIndex: number;
  position: number;
  result: SwapResult;
  /** A troca veio de uma sugestão por dor: "Usar este" também a marca como aceita (decisão 135). */
  suggestionId?: string;
};

/**
 * O plano ativo, dia a dia, para editar: cada exercício com o texto dos controles e as ações
 * (editar, subir, descer, trocar, duplicar, remover), "Adicionar exercício" por dia e "Gerar outro
 * plano". Cada mudança grava na hora; remover deixa "Desfazer" por 10 s ou até sair da tela.
 */
export function MyWorkoutScreen() {
  const { repositories, userId, timers } = useLocalData();
  // Os exercícios próprios aparecem no treino; o gerador não os usa (decisão 92). Lido a cada
  // desenho: um exercício criado no catálogo aparece aqui sem reabrir a aba.
  const catalogs = {
    global: repositories.catalog.domainCatalog(),
    // Com os próprios desativados: continuam no treino com o nome (decisão 101).
    all: repositories.catalog.domainCatalog({ ownerId: userId, includeInactive: true }),
  };
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [swap, setSwap] = useState<Swap | null>(null);
  const undoTimer = useRef<unknown>(null);
  // "Trocar no treino" da sugestão por dor chega aqui com o exercício e a sugestão (decisão 135).
  const params = useLocalSearchParams<{ swap?: string; suggestion?: string; at?: string }>();

  const clearUndo = useCallback(() => {
    if (undoTimer.current !== null) timers.clearTimeout(undoTimer.current as never);
    undoTimer.current = null;
    setRemoved(null);
  }, [timers]);
  // Sair da tela encerra o "Desfazer".
  useFocusEffect(useCallback(() => clearUndo, [clearUndo]));

  const active = repositories.plans.active();
  const allowed = generationGate(repositories.healthScreenings.status()).allowed;

  // Cada pedido de troca vem com um carimbo (`at`): atendido uma vez, durante o desenho.
  const request = params.swap
    ? `${params.swap}|${params.suggestion ?? ''}|${params.at ?? ''}`
    : null;
  const [handled, setHandled] = useState<string | null>(null);
  if (request && request !== handled && active) {
    setHandled(request);
    const dayIndex = active.workouts.findIndex((w) =>
      w.exercises.some((e) => e.id === params.swap),
    );
    if (dayIndex >= 0) {
      const position = active.workouts[dayIndex]!.exercises.findIndex((e) => e.id === params.swap);
      setSwap({
        rowId: params.swap!,
        dayIndex,
        position,
        result: proposeSwap(repositories, active, dayIndex, position, catalogs),
        suggestionId: params.suggestion || undefined,
      });
    }
  }

  if (!active) {
    return (
      <Screen>
        <OfflineNotice />
        <Text variant="title">Meu treino</Text>
        <StartPlanCard />
        {openCatalog}
      </Screen>
    );
  }

  const names = environmentNames(repositories);
  const byId = new Map(catalogs.all.exercises.map((e) => [e.id, e]));
  const blocked = new Set(repositories.exercisePreferences.blockedIds());
  const nameOf = (exerciseId: string) =>
    byId.get(exerciseId)?.name ?? 'Exercício removido do catálogo';

  const remove = (row: WorkoutExercise) => {
    clearUndo();
    setSwap(null);
    const gone = repositories.plans.removeExercise(row.id);
    setRemoved({ row: gone, name: nameOf(row.exerciseId) });
    undoTimer.current = timers.setTimeout(() => {
      undoTimer.current = null;
      setRemoved(null);
    }, UNDO_MS);
  };
  const undo = () => {
    if (!removed) return;
    repositories.plans.restoreExercise(removed.row);
    clearUndo();
  };

  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">Meu treino</Text>
      {removed ? (
        <View
          className="flex-row flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-3"
          accessibilityLiveRegion="polite"
          testID="undo-banner"
        >
          <Text className="flex-1">{`${removed.name} saiu do treino.`}</Text>
          <Button label="Desfazer" variant="secondary" onPress={undo} testID="undo-remove" />
        </View>
      ) : null}
      {active.workouts.map((workout, dayIndex) => {
        const day = repositories.generation.environment(workout.environmentId);
        const where = workout.environmentId ? (names.get(workout.environmentId) ?? null) : null;
        const time = workout.estimatedMinutes
          ? ` · cerca de ${formatDuration(workout.estimatedMinutes * 60)}`
          : '';
        const testID = `workout-day-${workout.position}`;
        return (
          <View
            key={workout.id}
            className="gap-3 rounded-xl border border-border bg-surface p-4"
            testID={testID}
          >
            <View className="gap-1">
              <Text variant="heading">{workout.name}</Text>
              <Text
                variant="caption"
                testID={`${testID}-info`}
              >{`${where ?? 'Sem ambiente'}${time}`}</Text>
              {where === null ? (
                <Text accessibilityRole="alert" testID={`${testID}-no-environment`}>
                  Escolha onde fazer este treino.
                </Text>
              ) : null}
            </View>
            <Button
              label={where === null ? 'Escolher ambiente' : 'Trocar ambiente'}
              variant="secondary"
              accessibilityLabel={`${where === null ? 'Escolher ambiente' : 'Trocar ambiente'}: ${workout.name}`}
              testID={`${testID}-environment`}
              onPress={() => router.push(`/workout-environment/${workout.id}`)}
            />
            {workout.exercises.length === 0 ? (
              <Text variant="muted">Nenhum exercício neste dia ainda.</Text>
            ) : null}
            {workout.exercises.map((row, position) => {
              const exercise = byId.get(row.exerciseId);
              const warning =
                exercise && day
                  ? improvisedWarning(
                      improvisedInUse(exercise, day.environment, catalogs.all.equipment),
                    )
                  : null;
              const proposal = swap?.rowId === row.id ? swap.result : null;
              return (
                <View key={row.id} className="gap-2" testID={`${testID}-exercise-${position}`}>
                  <ExerciseCard
                    id={row.id}
                    name={nameOf(row.exerciseId)}
                    prescription={rowPrescription(row, exercise?.isUnilateral ?? false)}
                    notes={row.notes}
                    isLocked={row.isLocked}
                    isBlocked={blocked.has(row.exerciseId)}
                    safetyWarning={warning}
                    isFirst={position === 0}
                    isLast={position === workout.exercises.length - 1}
                    onEdit={() => router.push(`/workout-exercise/${row.id}`)}
                    onMove={(direction) => repositories.plans.moveExercise(row.id, direction)}
                    onSwap={() =>
                      setSwap({
                        rowId: row.id,
                        dayIndex,
                        position,
                        result: proposeSwap(repositories, active, dayIndex, position, catalogs),
                      })
                    }
                    onDuplicate={() => repositories.plans.duplicateExercise(row.id)}
                    onRemove={() => remove(row)}
                  />
                  {proposal ? (
                    <View
                      className="gap-2 rounded-xl border-2 border-primary p-3"
                      accessibilityLiveRegion="polite"
                      testID="swap-proposal"
                    >
                      {proposal.ok ? (
                        <>
                          <Text>{`Trocar por ${nameOf(proposal.exercise.exerciseId)}?`}</Text>
                          <Text variant="caption">
                            {formatPrescription(proposal.exercise.prescription)}
                          </Text>
                          <Button
                            label="Usar este"
                            testID="swap-apply"
                            onPress={() => {
                              if (swap?.suggestionId) {
                                repositories.suggestions.acceptSwap(
                                  swap.suggestionId,
                                  proposal.exercise.exerciseId,
                                  proposal.exercise.prescription,
                                );
                              } else {
                                repositories.plans.replaceExercise(
                                  row.id,
                                  proposal.exercise.exerciseId,
                                  proposal.exercise.prescription,
                                );
                              }
                              setSwap(null);
                            }}
                          />
                          <Button
                            label="Sortear outro"
                            variant="secondary"
                            testID="swap-next"
                            onPress={() =>
                              setSwap({
                                rowId: row.id,
                                dayIndex,
                                position,
                                result: proposeSwap(
                                  repositories,
                                  active,
                                  dayIndex,
                                  position,
                                  catalogs,
                                ),
                                suggestionId: swap?.suggestionId,
                              })
                            }
                          />
                        </>
                      ) : (
                        <Text>{proposal.message}</Text>
                      )}
                      <Button
                        label="Cancelar"
                        variant="ghost"
                        testID="swap-cancel"
                        onPress={() => setSwap(null)}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
            <Button
              label="Adicionar exercício"
              variant="secondary"
              accessibilityLabel={`Adicionar exercício: ${workout.name}`}
              testID={`${testID}-add`}
              onPress={() => router.push(`/workout-add/${workout.id}`)}
            />
          </View>
        );
      })}
      {allowed ? (
        <Button
          label="Gerar outro plano"
          variant="secondary"
          testID="plan-generate"
          onPress={() => router.push('/plan-preview')}
        />
      ) : null}
      {openCatalog}
    </Screen>
  );
}
