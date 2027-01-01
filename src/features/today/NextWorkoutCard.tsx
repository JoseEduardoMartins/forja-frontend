import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import type { ActivePlan } from '@/data/repositories/plans';
import { formatDuration } from '@/domain/tracking/format';
import { nextWorkoutId } from '@/domain/workout/next';
import { startSession } from '@/features/session/actions';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, SingleChoice, Text } from '@/ui';

/**
 * O próximo treino do plano (decisão 109), com "Começar" e "Treinar em outro lugar hoje". A
 * pessoa pode escolher outro dia; a escolha vale só para agora.
 */
export function NextWorkoutCard({ active }: { active: ActivePlan }) {
  const { repositories } = useLocalData();
  const next = nextWorkoutId(active.workouts, repositories.sessions.lastCompletedWorkoutId());
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const workout =
    active.workouts.find((w) => w.id === picked) ?? active.workouts.find((w) => w.id === next);
  if (!workout) return null;
  const names = new Map(repositories.environments.list().map((e) => [e.id, e.name]));
  const where = workout.environmentId ? (names.get(workout.environmentId) ?? null) : null;
  const details = [
    where ?? 'Sem ambiente',
    workout.exercises.length === 1 ? '1 exercício' : `${workout.exercises.length} exercícios`,
    ...(workout.estimatedMinutes
      ? [`cerca de ${formatDuration(workout.estimatedMinutes * 60)}`]
      : []),
  ].join(' · ');

  const begin = () => {
    setError(null);
    const result = startSession(repositories, { workoutId: workout.id });
    if (result.ok) router.push(`/session/${result.sessionId}`);
    else setError(result.message);
  };

  return (
    <View className="gap-3 rounded-xl border border-border bg-surface p-4" testID="next-workout">
      <Text variant="caption">{workout.id === next ? 'Próximo treino' : 'Treino escolhido'}</Text>
      <Text variant="heading" testID="next-workout-name">
        {workout.name}
      </Text>
      <Text testID="next-workout-info">{details}</Text>
      {workout.exercises.length === 0 ? (
        <Text testID="next-workout-empty">
          Este treino ainda não tem exercícios. Adicione em Meu treino.
        </Text>
      ) : (
        <>
          <Button label="Começar" onPress={begin} testID="session-start" />
          <Button
            label="Treinar em outro lugar hoje"
            variant="secondary"
            onPress={() => router.push(`/session-elsewhere/${workout.id}`)}
            testID="session-elsewhere"
          />
        </>
      )}
      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="session-start-error">
          {error}
        </Text>
      ) : null}
      {active.workouts.length > 1 ? (
        <SingleChoice
          label="Fazer outro treino hoje"
          options={active.workouts.map((w) => ({
            value: w.id,
            label: w.name,
            description: w.id === next ? 'Próximo' : undefined,
          }))}
          value={workout.id}
          onChange={setPicked}
          testID="today-day"
        />
      ) : null}
      <Button
        label="Ver meu treino"
        variant="ghost"
        onPress={() => router.push('/workout')}
        testID="open-workout"
      />
    </View>
  );
}
