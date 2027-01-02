import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { matchesSearch } from '@/domain/environment/form';
import { addableExercises, startingPrescription } from '@/domain/workout/items';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text, TextField } from '@/ui';

import { sessionEnvironment, sessionInput } from './exercises';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * Adicionar um exercício à sessão (EXE-14): como no plano (decisões 91 e 100), só os possíveis no
 * ambiente da sessão, sem os bloqueados e os contraindicados. Entra no fim, só nesta sessão; vai
 * para o plano só com "Atualizar o treino" (decisão 118).
 */
export function SessionAddScreen({ sessionId }: { sessionId: string }) {
  const { repositories, userId } = useLocalData();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const setup = useMemo(() => {
    const session = repositories.sessions.get(sessionId);
    if (!session || session.status !== 'in_progress') return null;
    const catalog = repositories.catalog.domainCatalog({ ownerId: userId });
    const day = sessionEnvironment(repositories, session);
    const offered = addableExercises(catalog, day?.environment ?? null, {
      blockedIds: repositories.exercisePreferences.blockedIds(),
      limitations: repositories.limitations.areas(),
    });
    const where = (session.environmentSnapshot as { name?: string } | null)?.name ?? null;
    return { session, catalog, day, offered, where };
  }, [repositories, userId, sessionId]);

  if (!setup) {
    return (
      <Screen>
        <OfflineNotice />
        <EmptyState title="Treino não encontrado" description="Ele pode já ter terminado." />
        <Button label="Voltar" onPress={close} />
      </Screen>
    );
  }
  const { session, catalog, day, offered, where } = setup;
  const shown = offered.filter((e) => matchesSearch(e.name, query));

  const add = (exerciseId: string) => {
    const exercise = catalog.exercises.find((e) => e.id === exerciseId)!;
    const input = repositories.generation.input();
    const context = input.ok && day ? { input: input.input, day } : null;
    const { prescription } = startingPrescription(exercise, context, catalog);
    try {
      repositories.sessions.addExercise(session.id, sessionInput(exercise.id, prescription));
    } catch {
      setError('Não foi possível adicionar. O treino pode já ter terminado.');
      return;
    }
    close();
  };

  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">{`Adicionar a ${session.workoutNameSnapshot}`}</Text>
      <Text variant="muted" testID="session-add-where">
        {where
          ? `Só aparecem exercícios possíveis em ${where}. Vale só para esta sessão.`
          : 'Esta sessão não tem ambiente: aparecem todos os exercícios. Vale só para esta sessão.'}
      </Text>
      <TextField
        label="Buscar exercício"
        value={query}
        onChangeText={setQuery}
        testID="session-add-search"
      />
      {error ? (
        <Text accessibilityRole="alert" className="text-danger" testID="session-add-error">
          {error}
        </Text>
      ) : null}
      {shown.length === 0 ? (
        <Text variant="muted" testID="session-add-empty">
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
              testID={`session-add-${exercise.id}`}
            />
          ))}
        </View>
      )}
      <Button label="Cancelar" variant="ghost" onPress={close} testID="session-add-cancel" />
    </Screen>
  );
}
