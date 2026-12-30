import '../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createQueryClient } from '@/data/query-client';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { getAuthRuntime } from '@/features/auth/runtime';
import { LocalDataProvider } from '@/features/sync/LocalDataProvider';
import { getDataRuntime } from '@/features/sync/runtime';
import { LoadingState, ThemeProvider, useTheme } from '@/ui';

function ThemedStatusBar() {
  const { colorScheme } = useTheme();
  return <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />;
}

/**
 * Com conta neste aparelho (mesmo com a sessão vencida ou terminada), o app abre nos dados locais;
 * sem conta, só as telas de acesso.
 */
function RootNavigator() {
  const { state } = useAuth();
  const [dataRuntime] = useState(getDataRuntime);
  if (!state) return <LoadingState />;
  const hasAccount = state.status !== 'signed_out';
  return (
    <LocalDataProvider runtime={dataRuntime}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={hasAccount}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="onboarding" />
          <Stack.Screen name="reauth" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!hasAccount}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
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
