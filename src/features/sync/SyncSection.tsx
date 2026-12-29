import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Text } from '@/ui';

import { useLocalData } from './LocalDataProvider';
import { SyncStatusBadge } from './SyncStatusBadge';
import { blockedText, formatSyncedAt, pendingText, problemText } from './status';

/** Perfil: última sincronização, pendências e "Sincronizar agora" (continuação, seção 2.5). */
export function SyncSection() {
  const { sync, syncNow, retryBlocked } = useLocalData();
  const problem = problemText(sync.problem);
  return (
    <View className="gap-3" testID="sync-section">
      <Text variant="heading">Sincronização</Text>
      <SyncStatusBadge />
      <Text variant="muted" testID="sync-last">
        {formatSyncedAt(sync.lastSyncedAt)}
      </Text>
      <Text variant="muted" testID="sync-pending">
        {pendingText(sync.pending)}
      </Text>
      {problem ? (
        <Text variant="muted" accessibilityLiveRegion="polite" testID="sync-problem">
          {problem}
        </Text>
      ) : null}
      {sync.problem === 'unauthorized' ? (
        <Button label="Entrar de novo" onPress={() => router.push('/reauth')} />
      ) : (
        <Button
          label="Sincronizar agora"
          loading={sync.running}
          onPress={() => void syncNow()}
          testID="sync-now"
        />
      )}
      {sync.blocked > 0 ? (
        <View className="gap-2 rounded-xl border-2 border-danger p-4" testID="sync-blocked">
          <Text variant="body">{blockedText(sync.blocked)}</Text>
          <Text variant="muted">
            Os dados continuam salvos neste aparelho. Tente enviar de novo; se o problema continuar,
            revise o que você alterou por último.
          </Text>
          <Button
            label="Tentar enviar de novo"
            variant="secondary"
            disabled={sync.running}
            onPress={() => void retryBlocked()}
            testID="sync-retry-blocked"
          />
        </View>
      ) : null}
    </View>
  );
}
