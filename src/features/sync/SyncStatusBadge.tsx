import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { colorTokens, Text, toRgbString, useTheme } from '@/ui';
import type { ColorTokenName } from '@/ui';

import { useLocalData } from './LocalDataProvider';
import { SYNC_STATUS_LABEL, syncStatusOf, type SyncStatus } from './status';

const icons: Record<
  SyncStatus,
  { name: ComponentProps<typeof Ionicons>['name']; color: ColorTokenName }
> = {
  synced: { name: 'cloud-done-outline', color: 'muted-foreground' },
  local: { name: 'phone-portrait-outline', color: 'muted-foreground' },
  syncing: { name: 'sync-outline', color: 'muted-foreground' },
  attention: { name: 'alert-circle-outline', color: 'danger' },
};

/** Indicador discreto do estado: ícone e texto, nunca só cor (continuação, seção 2.5). */
export function SyncStatusBadge() {
  const { sync } = useLocalData();
  const { colorScheme } = useTheme();
  const status = syncStatusOf(sync);
  const icon = icons[status];
  const label = SYNC_STATUS_LABEL[status];
  return (
    <View
      accessible
      accessibilityLabel={`Sincronização: ${label}`}
      className="flex-row items-center gap-1"
      testID="sync-status"
    >
      <Ionicons
        name={icon.name}
        size={16}
        color={toRgbString(colorTokens[colorScheme][icon.color])}
      />
      <Text variant="caption" className={status === 'attention' ? 'text-danger' : undefined}>
        {label}
      </Text>
    </View>
  );
}
