import { EmptyState, Screen, Text } from '@/ui';

export function HistoryScreen() {
  return (
    <Screen>
      <Text variant="title">Histórico</Text>
      <EmptyState
        title="Nenhuma sessão registrada"
        description="Seus treinos concluídos e sua evolução aparecem aqui."
      />
    </Screen>
  );
}
