import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/ui';

import { useAuth } from './AuthProvider';

/** Abre "Entre de novo" uma vez quando a sessão termina; depois fica o aviso na tela Hoje. */
export function NeedsLoginPrompt() {
  const { state } = useAuth();
  const prompted = useRef(false);
  useEffect(() => {
    if (state?.status === 'needs_login' && !prompted.current) {
      prompted.current = true;
      router.push('/reauth');
    }
    if (state?.status === 'active') prompted.current = false;
  }, [state]);
  return null;
}

export function NeedsLoginBanner() {
  const { state } = useAuth();
  if (state?.status !== 'needs_login') return null;
  return (
    <View
      className="gap-2 rounded-xl border-2 border-danger bg-surface p-4"
      testID="needs-login-banner"
    >
      <Text variant="heading">Sessão terminada</Text>
      <Text variant="muted">
        Seus treinos continuam salvos neste aparelho. Entre de novo para voltar a sincronizar.
      </Text>
      <Button label="Entrar de novo" onPress={() => router.push('/reauth')} />
    </View>
  );
}
