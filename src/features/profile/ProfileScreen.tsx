import { View } from 'react-native';

import { EnvironmentsSection } from '@/features/environments/EnvironmentsSection';
import { HealthSection } from '@/features/health/HealthSection';
import { SignOutSection } from '@/features/sync/SignOutSection';
import { SyncSection } from '@/features/sync/SyncSection';
import { Button, Screen, Text, useTheme } from '@/ui';

import { PrivacySection } from './PrivacySection';
import { ProfileDataSection } from './ProfileDataSection';
import type { ThemePreference } from '@/ui';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

/** Perfil completo: sincronização e sair dependem dos dados do aparelho. */
export function ProfileScreen() {
  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">Perfil</Text>
      <SyncSection />
      <ProfileDataSection />
      <EnvironmentsSection />
      <HealthSection />
      <ThemeSection />
      <PrivacySection />
      <SignOutSection />
    </Screen>
  );
}

export function ThemeSection() {
  const { preference, setPreference } = useTheme();
  return (
    <>
      <View className="gap-3">
        <Text variant="heading">Tema</Text>
        <View className="flex-row flex-wrap gap-2">
          {themeOptions.map((option) => {
            const selected = option.value === preference;
            return (
              <Button
                key={option.value}
                label={selected ? `✓ ${option.label}` : option.label}
                accessibilityLabel={option.label}
                accessibilityHint={`Usar o tema ${option.label.toLowerCase()}`}
                accessibilityState={{ selected }}
                variant={selected ? 'primary' : 'secondary'}
                onPress={() => setPreference(option.value)}
              />
            );
          })}
        </View>
      </View>
    </>
  );
}
