import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/features/forms/FormMessage';
import { FormTextField } from '@/features/forms/FormTextField';
import { Button } from '@/ui';

import { useAuth } from './AuthProvider';
import { authFailureMessages } from './messages';
import { signInSchema, type SignInValues } from './schemas';

/** E-mail e senha. Usado ao entrar e ao entrar de novo depois de a sessão terminar. */
export function SignInForm({ onSuccess }: { onSuccess?: () => void }) {
  const { service } = useAuth();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    const parsed = signInSchema.parse(values);
    const result = await service.signIn(parsed.email, parsed.password);
    if (result.ok) onSuccess?.();
    else setFailure(authFailureMessages[result.failure]);
  });

  return (
    <>
      <FormTextField
        control={form.control}
        name="email"
        label="E-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        testID="sign-in-email"
      />
      <FormTextField
        control={form.control}
        name="password"
        label="Senha"
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        testID="sign-in-password"
      />
      <FormError message={failure} />
      <Button
        label="Entrar"
        loading={form.formState.isSubmitting}
        onPress={() => void submit()}
        testID="sign-in-submit"
      />
    </>
  );
}
