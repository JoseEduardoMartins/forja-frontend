import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/ui';

import { useLocalData } from './LocalDataProvider';

/**
 * Sair (decisão 21): sempre apaga o banco deste aparelho. Com alterações não enviadas, avisa e
 * oferece sincronizar antes; só apaga depois da confirmação. Cancelar mantém tudo.
 */
function unsentWarning(unsent: number): string {
  return unsent === 1
    ? '1 alteração ainda não foi para o servidor. Se sair agora, ela será apagada deste aparelho e perdida.'
    : `${unsent} alterações ainda não foram para o servidor. Se sair agora, elas serão apagadas deste aparelho e perdidas.`;
}

export function SignOutSection() {
  const { sync, syncNow, signOut } = useLocalData();
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const unsent = sync.pending + sync.blocked;

  if (!confirming) {
    return (
      <Button
        label="Sair"
        variant="secondary"
        onPress={() => setConfirming(true)}
        testID="sign-out"
      />
    );
  }

  const leave = async () => {
    setLeaving(true);
    await signOut();
  };

  return (
    <View
      className="gap-3 rounded-xl border border-border bg-surface p-4"
      testID="sign-out-confirm"
    >
      <Text variant="heading">Sair da conta?</Text>
      {unsent > 0 ? (
        <>
          <Text variant="body" accessibilityLiveRegion="polite" testID="sign-out-unsent">
            {unsentWarning(unsent)}
          </Text>
          <Button
            label="Sincronizar agora"
            loading={sync.running}
            disabled={leaving}
            onPress={() => void syncNow()}
            testID="sign-out-sync"
          />
          <Button
            label="Sair e apagar alterações"
            variant="danger"
            loading={leaving}
            disabled={sync.running}
            onPress={() => void leave()}
            testID="sign-out-discard"
          />
        </>
      ) : (
        <>
          <Text variant="body" testID="sign-out-safe">
            Tudo já está no servidor. Os dados deste aparelho serão apagados e voltam quando você
            entrar de novo.
          </Text>
          <Button
            label="Sair"
            variant="danger"
            loading={leaving}
            disabled={sync.running}
            onPress={() => void leave()}
            testID="sign-out-confirm-button"
          />
        </>
      )}
      <Button
        label="Cancelar"
        variant="ghost"
        disabled={leaving}
        onPress={() => setConfirming(false)}
        testID="sign-out-cancel"
      />
    </View>
  );
}
