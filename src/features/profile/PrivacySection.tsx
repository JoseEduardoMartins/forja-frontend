import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

const MESSAGES = {
  unavailable: 'Este aparelho não permite compartilhar arquivos.',
  failed: 'Não foi possível montar o arquivo. Tente de novo.',
} as const;

/**
 * No Perfil (LGPD): exportar os dados, sem internet e com o que está no aparelho (decisão 150), e
 * excluir a conta (decisão 151).
 */
export function PrivacySection() {
  const { exportData } = useLocalData();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [message, setMessage] = useState<string | null>(null);

  const share = async () => {
    // Toque duplo: um arquivo só.
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const result = await exportData();
      if (result !== 'shared') setMessage(MESSAGES[result]);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return (
    <View className="gap-3" testID="privacy-section">
      <Text variant="heading">Privacidade</Text>
      <Text variant="muted">
        O arquivo traz tudo o que é seu: perfil, pesos, saúde, ambientes, treinos e histórico.
      </Text>
      <Button
        label="Exportar meus dados"
        variant="secondary"
        loading={busy}
        onPress={() => void share()}
        testID="export-data"
      />
      {message ? (
        <Text accessibilityRole="alert" className="text-danger" testID="export-message">
          {message}
        </Text>
      ) : null}
      <Button
        label="Excluir conta"
        variant="danger"
        onPress={() => router.push('/delete-account')}
        testID="delete-account"
      />
    </View>
  );
}
