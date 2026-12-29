import { NeedsLoginBanner } from '@/features/auth/NeedsLogin';
import { SyncStatusBadge } from '@/features/sync/SyncStatusBadge';
import { EmptyState, Screen, Text } from '@/ui';

export function TodayScreen() {
  return (
    <Screen>
      <Text variant="title">Hoje</Text>
      <SyncStatusBadge />
      <NeedsLoginBanner />
      <EmptyState
        title="Nenhum treino por aqui ainda"
        description="Seu próximo treino e as sugestões de progressão vão aparecer aqui."
      />
    </Screen>
  );
}
