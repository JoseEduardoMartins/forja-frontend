import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { NeedsLoginPrompt } from '@/features/auth/NeedsLogin';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';
import { colorTokens, toRgbString, useTheme } from '@/ui';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IconName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    // As cores das abas vêm dos tokens como strings `rgb(...)`.
    return (
      <Ionicons name={name} color={typeof color === 'string' ? color : undefined} size={size} />
    );
  };
}

export default function TabsLayout() {
  const { colorScheme } = useTheme();
  const tokens = colorTokens[colorScheme];
  return (
    <LocalDataGate>
      <NeedsLoginPrompt />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: toRgbString(tokens.primary),
          tabBarInactiveTintColor: toRgbString(tokens['muted-foreground']),
          tabBarStyle: {
            backgroundColor: toRgbString(tokens.surface),
            borderTopColor: toRgbString(tokens.border),
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: 'Hoje', tabBarIcon: tabIcon('today-outline') }}
        />
        <Tabs.Screen
          name="workout"
          options={{ title: 'Meu treino', tabBarIcon: tabIcon('barbell-outline') }}
        />
        <Tabs.Screen
          name="history"
          options={{ title: 'Histórico', tabBarIcon: tabIcon('calendar-outline') }}
        />
        <Tabs.Screen
          name="profile"
          options={{ title: 'Perfil', tabBarIcon: tabIcon('person-circle-outline') }}
        />
      </Tabs>
    </LocalDataGate>
  );
}
