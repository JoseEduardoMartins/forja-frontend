import { router } from 'expo-router';

import { Button, Screen, Text } from '@/ui';

import { SignInForm } from './SignInForm';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** A sessão terminou no servidor: entrar de novo volta a sincronizar; nada local foi apagado. */
export function ReauthScreen() {
  return (
    <Screen scroll>
      <Text variant="title">Entre de novo</Text>
      <Text variant="muted">
        Sua sessão terminou. Seus treinos continuam salvos neste aparelho; entre de novo para voltar
        a sincronizar.
      </Text>
      <SignInForm onSuccess={close} />
      <Button label="Agora não" variant="ghost" onPress={close} testID="reauth-later" />
    </Screen>
  );
}
