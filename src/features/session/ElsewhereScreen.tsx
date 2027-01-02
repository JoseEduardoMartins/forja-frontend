import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { describeChange, hasChanges } from '@/domain/workout/environment-change';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { proposeDayEnvironment, type DayProposal } from '@/features/workouts/environment-change';
import { Button, EmptyState, Screen, SingleChoice, Text } from '@/ui';

import { startSession } from './actions';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * "Treinar em outro lugar hoje" (continuação, 4.2): escolhe o lugar, mostra o que troca e o que
 * sai antes de começar e começa a sessão adaptada. O plano não muda (EXE-06).
 */
export function ElsewhereScreen({ workoutId }: { workoutId: string }) {
  const { repositories, userId } = useLocalData();
  const workout = repositories.plans.active()?.workouts.find((w) => w.id === workoutId);
  const environments = repositories.environments
    .list()
    .filter((e) => e.id !== workout?.environmentId);
  const [chosen, setChosen] = useState<string | null>(null);
  const [proposal, setProposal] = useState<DayProposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!workout) {
    return (
      <Screen>
        <OfflineNotice />
        <EmptyState title="Treino não encontrado" description="Volte para Hoje." />
        <Button label="Voltar" variant="secondary" onPress={close} />
      </Screen>
    );
  }
  if (environments.length === 0) {
    return (
      <Screen>
        <OfflineNotice />
        <EmptyState
          title="Cadastre outro lugar"
          description="Com outro ambiente cadastrado, o treino de hoje se ajusta ao que existe nele."
        />
        <Button
          label="Cadastrar ambiente"
          onPress={() => router.replace('/environment/new')}
          testID="elsewhere-create"
        />
        <Button label="Cancelar" variant="ghost" onPress={close} />
      </Screen>
    );
  }

  const catalog = repositories.catalog.domainCatalog({ ownerId: userId, includeInactive: true });
  const nameOf = (id: string) => catalog.exercises.find((e) => e.id === id)?.name ?? 'Exercício';
  const choose = (environmentId: string) => {
    setChosen(environmentId);
    setError(null);
    setProposal(proposeDayEnvironment(repositories, userId, workout, environmentId));
  };
  const begin = () => {
    if (!chosen || !proposal?.ok) return;
    const result = startSession(repositories, {
      workoutId: workout.id,
      environmentId: chosen,
      changes: proposal.changes,
    });
    if (!result.ok) {
      setError(result.message);
      setProposal(null);
      setChosen(null);
      return;
    }
    router.replace(`/session/${result.sessionId}`);
  };
  const changes = proposal?.ok ? proposal.changes.filter((c) => c.kind !== 'kept') : [];
  const kept = proposal?.ok ? proposal.changes.filter((c) => c.kind !== 'removed').length : 0;

  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">Treinar em outro lugar hoje</Text>
      <Text>{`Só a sessão de hoje muda. ${workout.name} continua igual no seu plano.`}</Text>
      <SingleChoice
        label="Onde você vai treinar hoje?"
        options={environments.map((e) => ({ value: e.id, label: e.name }))}
        value={chosen}
        onChange={choose}
        testID="elsewhere-env"
      />
      {proposal && !proposal.ok ? (
        <Text accessibilityRole="alert" testID="elsewhere-message">
          {proposal.message}
        </Text>
      ) : null}
      {proposal?.ok ? (
        <View className="gap-2" testID="elsewhere-review">
          {hasChanges(proposal.changes) ? (
            <>
              <Text variant="heading">O que muda hoje</Text>
              {changes.map((change, i) => (
                <Text key={`${change.fromExerciseId}-${i}`} testID={`elsewhere-change-${i}`}>
                  {describeChange(change, nameOf)}
                </Text>
              ))}
            </>
          ) : (
            <Text testID="elsewhere-same">Todos os exercícios dão para fazer neste lugar.</Text>
          )}
          {kept === 0 ? (
            <Text accessibilityRole="alert" testID="elsewhere-empty">
              Nenhum exercício do treino dá para fazer neste lugar.
            </Text>
          ) : (
            <Button label="Começar aqui" onPress={begin} testID="elsewhere-start" />
          )}
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="elsewhere-error">
          {error}
        </Text>
      ) : null}
      <Button label="Cancelar" variant="ghost" onPress={close} testID="elsewhere-cancel" />
    </Screen>
  );
}
