import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/features/forms/FormMessage';
import { FormTextField } from '@/features/forms/FormTextField';
import { Button, Screen, Text } from '@/ui';

import { useAuth } from './AuthProvider';
import { authFailureMessages, NEEDS_INTERNET, OFFLINE_NOW } from './messages';
import { OfflineHint } from './OfflineHint';
import { PASSWORD_MIN_LENGTH, signUpSchema, type SignUpValues } from './schemas';

export function SignUpScreen() {
  const { service, online } = useAuth();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '', confirm: '' },
  });

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    const parsed = signUpSchema.parse(values);
    const result = await service.signUp(parsed.email, parsed.password);
    if (!result.ok) setFailure(authFailureMessages[result.failure]);
  });

  return (
    <Screen>
      <Text variant="title">Criar conta</Text>
      <Text variant="muted">Comece com seu e-mail e uma senha.</Text>
      <FormTextField
        control={form.control}
        name="email"
        label="E-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        testID="sign-up-email"
      />
      <FormTextField
        control={form.control}
        name="password"
        label="Senha"
        hint={`Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        testID="sign-up-password"
      />
      <FormTextField
        control={form.control}
        name="confirm"
        label="Confirme a senha"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        testID="sign-up-confirm"
      />
      <FormError message={failure} />
      <OfflineHint online={online} message={OFFLINE_NOW.signUp} />
      <Button
        label="Criar conta"
        loading={form.formState.isSubmitting}
        disabled={!online}
        onPress={() => void submit()}
        testID="sign-up-submit"
      />
      <Button label="Já tenho conta" variant="ghost" onPress={() => router.replace('/sign-in')} />
      <Text variant="caption">{NEEDS_INTERNET}</Text>
    </Screen>
  );
}
