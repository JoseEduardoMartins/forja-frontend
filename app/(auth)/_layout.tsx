import { Stack } from 'expo-router';

// Sem conta, o app abre em "Entrar".
export const unstable_settings = { anchor: 'sign-in' };

export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
