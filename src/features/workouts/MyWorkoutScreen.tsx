import { router } from 'expo-router';
import { useMemo } from 'react';

import { rowPrescription } from '@/data/repositories/plans';
import { generationGate } from '@/domain/profile/screening';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Screen, Text } from '@/ui';

import { environmentNames } from './actions';
import { DayCard } from './DayCard';
import { StartPlanCard } from './StartPlanCard';

/**
 * O plano ativo, dia a dia, com o texto dos controles de cada exercício. Sem plano, as mesmas
 * opções de Hoje. "Gerar outro plano" abre a prévia; o plano atual só muda se a prévia for usada
 * (GER-27).
 */
export function MyWorkoutScreen() {
  const { repositories, userId } = useLocalData();
  // Os exercícios próprios aparecem no treino; o gerador não os usa (decisão 92).
  const catalog = useMemo(
    () => repositories.catalog.domainCatalog({ ownerId: userId }),
    [repositories, userId],
  );
  const active = repositories.plans.active();
  const allowed = generationGate(repositories.healthScreenings.status()).allowed;

  if (!active) {
    return (
      <Screen scroll>
        <Text variant="title">Meu treino</Text>
        <StartPlanCard />
      </Screen>
    );
  }

  const names = environmentNames(repositories);
  const byId = new Map(catalog.exercises.map((e) => [e.id, e]));
  return (
    <Screen scroll>
      <Text variant="title">Meu treino</Text>
      {active.workouts.map((workout) => (
        <DayCard
          key={workout.id}
          testID={`workout-day-${workout.position}`}
          name={workout.name}
          environmentName={
            workout.environmentId ? (names.get(workout.environmentId) ?? null) : null
          }
          estimatedSeconds={workout.estimatedMinutes ? workout.estimatedMinutes * 60 : null}
          exercises={workout.exercises.map((e) => {
            const exercise = byId.get(e.exerciseId);
            return {
              key: e.id,
              name: exercise?.name ?? 'Exercício removido do catálogo',
              prescription: rowPrescription(e, exercise?.isUnilateral ?? false),
            };
          })}
        />
      ))}
      {allowed ? (
        <Button
          label="Gerar outro plano"
          variant="secondary"
          testID="plan-generate"
          onPress={() => router.push('/plan-preview')}
        />
      ) : null}
    </Screen>
  );
}
