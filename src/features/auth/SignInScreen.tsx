import { router } from 'expo-router';

import { Button, Screen, Text } from '@/ui';

import { NEEDS_INTERNET } from './messages';
import { SignInForm } from './SignInForm';

export function SignInScreen() {
  return (
    <Screen scroll>
      <Text variant="title">Entrar</Text>
      <Text variant="muted">Acesse com seu e-mail e senha.</Text>
      <SignInForm />
      <Button
        label="Esqueci minha senha"
        variant="ghost"
        onPress={() => router.push('/forgot-password')}
      />
      <Button label="Criar conta" variant="secondary" onPress={() => router.push('/sign-up')} />
      <Text variant="caption">{NEEDS_INTERNET}</Text>
    </Screen>
  );
}
