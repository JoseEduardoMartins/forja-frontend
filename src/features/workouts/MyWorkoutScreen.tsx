import { EmptyState, Screen, Text } from '@/ui';

export function MyWorkoutScreen() {
  return (
    <Screen>
      <Text variant="title">Meu treino</Text>
      <EmptyState
        title="Você ainda não tem um treino"
        description="Depois do questionário, geramos um treino para você editar como quiser."
      />
    </Screen>
  );
}
