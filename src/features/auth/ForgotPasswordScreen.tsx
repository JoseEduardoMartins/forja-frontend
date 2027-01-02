import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/features/forms/FormMessage';
import { FormTextField } from '@/features/forms/FormTextField';
import { Button, Screen, Text } from '@/ui';

import { useAuth } from './AuthProvider';
import { authFailureMessages, NEEDS_INTERNET, OFFLINE_NOW } from './messages';
import { OfflineHint } from './OfflineHint';
import {
  PASSWORD_MIN_LENGTH,
  resetPasswordSchema,
  resetRequestSchema,
  type ResetPasswordValues,
  type ResetRequestValues,
} from './schemas';

/**
 * Recuperação em dois passos: o e-mail recebe um código de 6 números, digitado aqui com a senha
 * nova. Ao concluir, a pessoa já entra no app.
 */
export function ForgotPasswordScreen() {
  const { service, online } = useAuth();
  const [email, setEmail] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  const requestForm = useForm<ResetRequestValues>({
    resolver: zodResolver(resetRequestSchema),
    defaultValues: { email: '' },
  });
  const resetForm = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { code: '', password: '', confirm: '' },
  });

  const request = async (address: string) => {
    setFailure(null);
    const result = await service.requestPasswordReset(address);
    if (result.ok) setEmail(address);
    else setFailure(authFailureMessages[result.failure]);
    return result.ok;
  };

  const submitRequest = requestForm.handleSubmit(async (values) => {
    await request(resetRequestSchema.parse(values).email);
  });

  const submitReset = resetForm.handleSubmit(async (values) => {
    if (!email) return;
    setFailure(null);
    const parsed = resetPasswordSchema.parse(values);
    const result = await service.resetPassword(email, parsed.code, parsed.password);
    if (!result.ok) setFailure(authFailureMessages[result.failure]);
  });

  if (!email) {
    return (
      <Screen>
        <Text variant="title">Recuperar senha</Text>
        <Text variant="muted">Enviaremos um código para o seu e-mail.</Text>
        <FormTextField
          control={requestForm.control}
          name="email"
          label="E-mail"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          testID="reset-email"
        />
        <FormError message={failure} />
        <OfflineHint online={online} message={OFFLINE_NOW.reset} />
        <Button
          label="Enviar código"
          loading={requestForm.formState.isSubmitting}
          disabled={!online}
          onPress={() => void submitRequest()}
          testID="reset-request-submit"
        />
        <Text variant="caption">{NEEDS_INTERNET}</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title">Recuperar senha</Text>
      <Text variant="muted">
        Se houver uma conta com {email}, ela vai receber um código de 6 números. Digite o código e a
        senha nova.
      </Text>
      <FormTextField
        control={resetForm.control}
        name="code"
        label="Código"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        testID="reset-code"
      />
      <FormTextField
        control={resetForm.control}
        name="password"
        label="Senha nova"
        hint={`Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        testID="reset-password"
      />
      <FormTextField
        control={resetForm.control}
        name="confirm"
        label="Confirme a senha nova"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        testID="reset-confirm"
      />
      <FormError message={failure} />
      <OfflineHint online={online} message={OFFLINE_NOW.reset} />
      <Button
        label="Salvar senha nova"
        loading={resetForm.formState.isSubmitting}
        disabled={!online}
        onPress={() => void submitReset()}
        testID="reset-submit"
      />
      <Button
        label={resent ? 'Código reenviado' : 'Reenviar código'}
        variant="ghost"
        disabled={resent || !online}
        testID="reset-resend"
        onPress={async () => setResent(await request(email))}
      />
    </Screen>
  );
}
