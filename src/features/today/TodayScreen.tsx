import { NeedsLoginBanner } from '@/features/auth/NeedsLogin';
import { HealthGateCard } from '@/features/health/HealthGateCard';
import { SyncStatusBadge } from '@/features/sync/SyncStatusBadge';
import { EmptyState, Screen, Text } from '@/ui';

export function TodayScreen() {
  return (
    <Screen scroll>
      <Text variant="title">Hoje</Text>
      <SyncStatusBadge />
      <NeedsLoginBanner />
      <HealthGateCard />
      <EmptyState
        title="Nenhum treino por aqui ainda"
        description="Seu próximo treino e as sugestões de progressão vão aparecer aqui."
      />
    </Screen>
  );
}
