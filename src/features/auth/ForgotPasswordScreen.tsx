import { Screen, Text } from '@/ui';

/** Esqueleto: a recuperação de senha chega na Fase 4. */
export function ForgotPasswordScreen() {
  return (
    <Screen>
      <Text variant="title">Recuperar senha</Text>
      <Text variant="muted">Enviaremos um link para o seu e-mail.</Text>
    </Screen>
  );
}
