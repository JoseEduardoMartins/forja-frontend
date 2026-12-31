import { Stack } from 'expo-router';

import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function OnboardingLayout() {
  return (
    <LocalDataGate>
      <Stack screenOptions={{ headerShown: false }} />
    </LocalDataGate>
  );
}
