import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { colorTokens, Text, toRgbString, useTheme } from '@/ui';

import { useLocalData } from './LocalDataProvider';

export const OFFLINE_NOTICE =
  'Sem internet. Tudo continua funcionando neste aparelho e será enviado quando a conexão voltar.';

/**
 * No topo das abas e das telas do treino (decisão 153): ícone e texto, nunca só cor. Anunciado ao
 * leitor de tela quando aparece.
 */
export function OfflineNotice() {
  const { online } = useLocalData();
  const { colorScheme } = useTheme();
  if (online) return null;
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={OFFLINE_NOTICE}
      className="flex-row items-start gap-2 rounded-xl border border-border bg-surface-muted p-3"
      testID="offline-notice"
    >
      <Ionicons
        name="cloud-offline-outline"
        size={20}
        color={toRgbString(colorTokens[colorScheme].foreground)}
      />
      <Text className="flex-1">{OFFLINE_NOTICE}</Text>
    </View>
  );
}
