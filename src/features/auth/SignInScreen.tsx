import { Screen, Text } from '@/ui';

/** Esqueleto: o login com e-mail e senha chega na Fase 4. */
export function SignInScreen() {
  return (
    <Screen>
      <Text variant="title">Entrar</Text>
      <Text variant="muted">Acesse com seu e-mail e senha.</Text>
    </Screen>
  );
}
