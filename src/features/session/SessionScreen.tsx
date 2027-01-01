import { router } from 'expo-router';
import { View } from 'react-native';

import { formatPrescription } from '@/domain/tracking/format';
import { prescriptionOf } from '@/domain/tracking/snapshot';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text } from '@/ui';

const toToday = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** A sessão em andamento: o treino copiado ao começar, exercício por exercício. */
export function SessionScreen({ sessionId }: { sessionId: string }) {
  const { repositories } = useLocalData();
  const session = repositories.sessions.get(sessionId);
  if (!session) {
    return (
      <Screen>
        <EmptyState title="Treino não encontrado" description="Volte para Hoje." />
        <Button label="Voltar para Hoje" variant="secondary" onPress={toToday} />
      </Screen>
    );
  }
  const where = (session.environmentSnapshot as { name?: string } | null)?.name ?? null;
  return (
    <Screen scroll>
      <Text variant="title">{session.workoutNameSnapshot}</Text>
      {where ? <Text variant="caption" testID="session-environment">{`Em ${where}`}</Text> : null}
      {session.status !== 'in_progress' ? (
        <Text accessibilityRole="alert" testID="session-finished">
          Este treino já terminou.
        </Text>
      ) : null}
      {session.exercises.length === 0 ? (
        <Text variant="muted">Nenhum exercício nesta sessão.</Text>
      ) : null}
      {session.exercises.map((exercise, i) => (
        <View
          key={exercise.id}
          className="gap-1 rounded-xl border border-border bg-surface p-4"
          testID={`session-exercise-${i}`}
        >
          <Text variant="heading">{exercise.exerciseNameSnapshot}</Text>
          <Text>{formatPrescription(prescriptionOf(exercise.prescription))}</Text>
        </View>
      ))}
      <Button label="Voltar para Hoje" variant="ghost" onPress={toToday} testID="session-back" />
    </Screen>
  );
}
