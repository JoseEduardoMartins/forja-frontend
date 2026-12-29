import { View } from 'react-native';

import { Button, Screen, Text, useTheme } from '@/ui';
import type { ThemePreference } from '@/ui';

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

export function ProfileScreen() {
  const { preference, setPreference } = useTheme();
  return (
    <Screen scroll>
      <Text variant="title">Perfil</Text>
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
    </Screen>
  );
}
