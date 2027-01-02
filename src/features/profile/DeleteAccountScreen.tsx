import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Screen, Text, TextField } from '@/ui';

const CONFIRMATION = 'EXCLUIR';

const MESSAGES = {
  offline: 'Excluir a conta precisa de internet. Conecte-se e tente de novo.',
  unknown: 'Não foi possível excluir a conta. Tente de novo.',
} as const;

const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

/**
 * Excluir a conta (decisão 151): só com internet, digitando "EXCLUIR". Avisa o que ainda não foi
 * enviado, porque se perde. Deu certo: o banco do aparelho é apagado e o app volta para entrar.
 */
export function DeleteAccountScreen() {
  const { online, sync, deleteAccount } = useLocalData();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const unsent = sync.pending + sync.blocked;
  const confirmed = typed.trim().toUpperCase() === CONFIRMATION;

  const remove = async () => {
    if (running.current || !confirmed || !online) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const result = await deleteAccount();
    if (!result.ok) {
      running.current = false;
      setBusy(false);
      setMessage(MESSAGES[result.failure]);
    }
  };

  return (
    <Screen scroll>
      <Text variant="title">Excluir conta</Text>
      <View className="gap-2">
        <Text>
          A conta e todos os seus dados serão apagados do servidor e deste aparelho: perfil, saúde,
          ambientes, treinos e histórico. Não dá para desfazer.
        </Text>
        <Text variant="muted">
          Se quiser guardar uma cópia, use antes “Exportar meus dados” no Perfil.
        </Text>
        {unsent > 0 ? (
          <Text accessibilityRole="alert" testID="delete-unsent">
            {unsent === 1
              ? '1 alteração ainda não foi enviada e será perdida.'
              : `${unsent} alterações ainda não foram enviadas e serão perdidas.`}
          </Text>
        ) : null}
      </View>
      <TextField
        label={`Digite ${CONFIRMATION} para confirmar`}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        testID="delete-confirmation"
      />
      {!online ? (
        <Text accessibilityRole="alert" testID="delete-offline">
          {MESSAGES.offline}
        </Text>
      ) : null}
      {message && online ? (
        <Text accessibilityRole="alert" className="text-danger" testID="delete-message">
          {message}
        </Text>
      ) : null}
      <Button
        label="Excluir minha conta"
        variant="danger"
        loading={busy}
        disabled={!confirmed || !online}
        onPress={() => void remove()}
        testID="delete-submit"
      />
      <Button label="Cancelar" variant="secondary" onPress={close} testID="delete-cancel" />
    </Screen>
  );
}
