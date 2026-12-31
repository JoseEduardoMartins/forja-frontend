import { router } from 'expo-router';
import { View } from 'react-native';

import { NeedsLoginBanner } from '@/features/auth/NeedsLogin';
import { HealthGateCard } from '@/features/health/HealthGateCard';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { SyncStatusBadge } from '@/features/sync/SyncStatusBadge';
import { StartPlanCard } from '@/features/workouts/StartPlanCard';
import { Button, Screen, Text } from '@/ui';

export function TodayScreen() {
  const { repositories } = useLocalData();
  const active = repositories.plans.active();
  return (
    <Screen scroll>
      <Text variant="title">Hoje</Text>
      <SyncStatusBadge />
      <NeedsLoginBanner />
      <HealthGateCard />
      {active ? (
        <View className="gap-3 rounded-xl border border-border bg-surface p-4" testID="active-plan">
          <Text variant="heading">Seu treino está pronto</Text>
          <Text>
            {active.workouts.length === 1
              ? '1 treino na semana.'
              : `${active.workouts.length} treinos na semana.`}
          </Text>
          <Button label="Ver meu treino" onPress={() => router.push('/workout')} />
        </View>
      ) : (
        <StartPlanCard />
      )}
    </Screen>
  );
}
