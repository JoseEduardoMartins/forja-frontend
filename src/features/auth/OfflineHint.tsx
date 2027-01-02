import { Text } from '@/ui';

/** Sem internet, diz por que o botão está desativado (decisão 153). Anunciado ao aparecer. */
export function OfflineHint({ online, message }: { online: boolean; message: string }) {
  if (online) return null;
  return (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" testID="auth-offline">
      {message}
    </Text>
  );
}
