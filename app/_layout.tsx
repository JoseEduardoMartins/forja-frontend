import '../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createQueryClient } from '@/data/query-client';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { getAuthRuntime } from '@/features/auth/runtime';
import { LocalDataProvider, useOnboardingGate } from '@/features/sync/LocalDataProvider';
import { getDataRuntime } from '@/features/sync/runtime';
import { LoadingState, ThemeProvider, useTheme } from '@/ui';

function ThemedStatusBar() {
  const { colorScheme } = useTheme();
  return <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />;
}

/**
 * Com conta neste aparelho (mesmo com a sessão vencida ou terminada), o app abre nos dados locais;
 * sem conta, só as telas de acesso. Com conta e sem o questionário concluído, só o questionário
 * (decisão 69); depois de concluído, ele não volta.
 */
function Routes({ hasAccount }: { hasAccount: boolean }) {
  const gate = useOnboardingGate();
  // Enquanto o banco abre, as abas esperam com o carregando (trocar a pilha desmontaria a
  // navegação); se não abriu, elas mostram o erro. Só "pendente" desvia para o questionário.
  const onboarded = gate !== 'pending';
  // Para onde vai quem cai numa tela que não pode ver agora (sem isso, o Expo Router volta para a
  // âncora, que pode ser outra tela protegida).
  const home = !hasAccount ? '(auth)' : onboarded ? '(tabs)' : 'onboarding';
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={hasAccount && onboarded} redirectTo={home}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="screening" options={{ presentation: 'modal' }} />
        <Stack.Screen name="environment/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="plan-preview" options={{ presentation: 'modal', title: 'Prévia' }} />
        <Stack.Screen name="workout-exercise/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="workout-add/[workoutId]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="workout-environment/[workoutId]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="catalog/index" options={{ presentation: 'modal' }} />
        <Stack.Screen name="catalog/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="custom-exercise/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="session/[id]" />
        <Stack.Screen name="session-elsewhere/[workoutId]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="session-add/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="session-exercise/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="session-summary/[id]" />
        <Stack.Screen name="history-session/[id]" />
        <Stack.Screen name="history-exercise/[id]" />
        <Stack.Screen name="profile-data" options={{ presentation: 'modal' }} />
        <Stack.Screen name="preferences" options={{ presentation: 'modal' }} />
        <Stack.Screen name="delete-account" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={hasAccount && !onboarded} redirectTo={home}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={hasAccount} redirectTo={home}>
        <Stack.Screen name="reauth" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={!hasAccount} redirectTo={home}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

function RootNavigator() {
  const { state } = useAuth();
  const [dataRuntime] = useState(getDataRuntime);
  if (!state) return <LoadingState />;
  return (
    <LocalDataProvider runtime={dataRuntime}>
      <Routes hasAccount={state.status !== 'signed_out'} />
    </LocalDataProvider>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [authRuntime] = useState(getAuthRuntime);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider runtime={authRuntime}>
            <ThemedStatusBar />
            <RootNavigator />
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
