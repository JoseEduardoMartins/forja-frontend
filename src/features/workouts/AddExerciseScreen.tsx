import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { matchesSearch } from '@/domain/environment/form';
import { addableExercises, startingPrescription } from '@/domain/workout/items';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text, TextField } from '@/ui';

import { environmentNames } from './actions';

const close = () => (router.canGoBack() ? router.back() : router.replace('/workout'));

/**
 * Adicionar um exercício a um dia (decisões 91 e 100): só os possíveis no ambiente do dia, sem os
 * bloqueados e os contraindicados, com os exercícios próprios da conta. O escolhido entra no fim do dia com a
 * prescrição do perfil.
 */
export function AddExerciseScreen({ workoutId }: { workoutId: string }) {
  const { repositories, userId } = useLocalData();
  const [query, setQuery] = useState('');
  const setup = useMemo(() => {
    const workout = repositories.plans.active()?.workouts.find((w) => w.id === workoutId);
    if (!workout) return null;
    const catalog = repositories.catalog.domainCatalog({ ownerId: userId });
    const day = repositories.generation.environment(workout.environmentId);
    const offered = addableExercises(catalog, day?.environment ?? null, {
      blockedIds: repositories.exercisePreferences.blockedIds(),
      limitations: repositories.limitations.areas(),
    });
    return { workout, catalog, day, offered };
  }, [repositories, userId, workoutId]);

  if (!setup) {
    return (
      <Screen>
        <EmptyState title="Treino não encontrado" description="Volte para Meu treino." />
        <Button label="Voltar" onPress={close} />
      </Screen>
    );
  }
  const { workout, catalog, day, offered } = setup;
  const where = day?.id ? environmentNames(repositories).get(day.id) : null;
  const shown = offered.filter((e) => matchesSearch(e.name, query));

  const add = (exerciseId: string) => {
    const exercise = catalog.exercises.find((e) => e.id === exerciseId)!;
    const input = repositories.generation.input();
    const context = input.ok && day ? { input: input.input, day } : null;
    const { prescription } = startingPrescription(exercise, context, catalog);
    repositories.plans.addExercise(workout.id, exercise.id, prescription);
    close();
  };

  return (
    <Screen scroll>
      <Text variant="title">{`Adicionar a ${workout.name}`}</Text>
      <Text variant="muted" testID="add-where">
        {where
          ? `Só aparecem exercícios possíveis em ${where}.`
          : 'Este treino não tem ambiente: aparecem todos os exercícios.'}
      </Text>
      <TextField
        label="Buscar exercício"
        value={query}
        onChangeText={setQuery}
        testID="add-search"
      />
      {shown.length === 0 ? (
        <Text variant="muted" testID="add-empty">
          Nenhum exercício encontrado.
        </Text>
      ) : (
        <View className="gap-2">
          {shown.map((exercise) => (
            <Button
              key={exercise.id}
              label={exercise.name}
              variant="secondary"
              accessibilityLabel={`Adicionar ${exercise.name}`}
              onPress={() => add(exercise.id)}
              testID={`add-${exercise.id}`}
            />
          ))}
        </View>
      )}
      <Button label="Cancelar" variant="ghost" onPress={close} />
    </Screen>
  );
}
