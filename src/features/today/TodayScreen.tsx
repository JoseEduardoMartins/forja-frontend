import { EmptyState, Screen, Text } from '@/ui';

export function TodayScreen() {
  return (
    <Screen>
      <Text variant="title">Hoje</Text>
      <EmptyState
        title="Nenhum treino por aqui ainda"
        description="Seu próximo treino e as sugestões de progressão vão aparecer aqui."
      />
    </Screen>
  );
}
