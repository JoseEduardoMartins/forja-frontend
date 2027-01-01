import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { describeChange, hasChanges } from '@/domain/workout/environment-change';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, SingleChoice, Text } from '@/ui';

import { proposeDayEnvironment, type DayProposal } from './environment-change';

const close = () => (router.canGoBack() ? router.back() : router.replace('/workout'));

/**
 * Onde fazer um dia do plano (decisões 95 e 96). Ao escolher outro ambiente, mostra o que troca e o
 * que sai; "Aplicar trocas" grava o ambiente e os exercícios juntos, "Cancelar" não muda nada.
 */
export function WorkoutEnvironmentScreen({ workoutId }: { workoutId: string }) {
  const { repositories, userId } = useLocalData();
  const workout = repositories.plans.active()?.workouts.find((w) => w.id === workoutId);
  const environments = repositories.environments.list();
  const current = environments.some((e) => e.id === workout?.environmentId)
    ? workout!.environmentId
    : null;
  const [chosen, setChosen] = useState<string | null>(current);
  const [proposal, setProposal] = useState<DayProposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!workout) {
    return (
      <Screen>
        <EmptyState title="Treino não encontrado" description="Volte para Meu treino." />
        <Button label="Voltar" variant="secondary" onPress={close} />
      </Screen>
    );
  }
  if (environments.length === 0) {
    return (
      <Screen>
        <EmptyState
          title="Cadastre onde você treina"
          description="Com um ambiente, o treino usa só o que existe nele."
        />
        <Button
          label="Cadastrar ambiente"
          onPress={() => router.replace('/environment/new')}
          testID="day-env-create"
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
    setProposal(
      environmentId === current
        ? null
        : proposeDayEnvironment(repositories, userId, workout, environmentId),
    );
  };
  const apply = () => {
    if (!chosen || !proposal?.ok) return;
    try {
      repositories.plans.changeWorkoutEnvironment(workout.id, chosen, proposal.changes);
      close();
    } catch {
      setError('O treino mudou enquanto você revisava. Escolha o ambiente de novo.');
      setProposal(null);
      setChosen(current);
    }
  };
  const changes = proposal?.ok ? proposal.changes.filter((c) => c.kind !== 'kept') : [];

  return (
    <Screen scroll>
      <Text variant="title">{`Onde fazer ${workout.name}`}</Text>
      {current === null ? (
        <Text accessibilityRole="alert" testID="day-env-missing">
          Escolha onde fazer este treino.
        </Text>
      ) : null}
      <SingleChoice
        label="Ambiente"
        options={environments.map((e) => ({
          value: e.id,
          label: e.name,
          description: e.id === current ? 'Ambiente atual' : undefined,
        }))}
        value={chosen}
        onChange={choose}
        testID="day-env"
      />
      {proposal && !proposal.ok ? (
        <Text accessibilityRole="alert" testID="day-env-message">
          {proposal.message}
        </Text>
      ) : null}
      {proposal?.ok ? (
        <View className="gap-2" testID="day-env-review">
          {hasChanges(proposal.changes) ? (
            <>
              <Text variant="heading">O que muda</Text>
              {changes.map((change, i) => (
                <Text key={`${change.fromExerciseId}-${i}`} testID={`day-env-change-${i}`}>
                  {describeChange(change, nameOf)}
                </Text>
              ))}
            </>
          ) : (
            <Text testID="day-env-same">Todos os exercícios dão para fazer neste ambiente.</Text>
          )}
          <Button
            label={hasChanges(proposal.changes) ? 'Aplicar trocas' : 'Usar este ambiente'}
            onPress={apply}
            testID="day-env-apply"
          />
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="day-env-error">
          {error}
        </Text>
      ) : null}
      <Button label="Cancelar" variant="ghost" onPress={close} testID="day-env-cancel" />
    </Screen>
  );
}
