import { Text } from '@/ui';

/** Mensagem de erro do formulário inteiro, anunciada ao leitor de tela. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="text-base text-danger"
    >
      {message}
    </Text>
  );
}
