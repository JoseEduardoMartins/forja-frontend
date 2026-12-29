import { router } from 'expo-router';

import { EmptyState, Screen } from '@/ui';

export default function NotFoundScreen() {
  return (
    <Screen>
      <EmptyState
        title="Página não encontrada"
        description="Este endereço não existe no app."
        actionLabel="Ir para o início"
        onAction={() => router.replace('/')}
      />
    </Screen>
  );
}
