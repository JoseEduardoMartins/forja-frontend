import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { GATE_MESSAGES, generationGate } from '@/domain/profile/screening';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

const TITLES = {
  screening_missing: 'Falta a triagem de saúde',
  consent_outdated: 'O termo de saúde mudou',
  clearance_required: 'Liberação médica pendente',
} as const;

/**
 * Em Hoje: por que a geração automática está bloqueada e o que fazer (decisões 70 e 71). Some
 * quando a geração está liberada.
 */
export function HealthGateCard() {
  const { repositories } = useLocalData();
  const gate = generationGate(repositories.healthScreenings.status());
  const [confirming, setConfirming] = useState(false);
  if (gate.allowed) return null;

  return (
    <View className="gap-3 rounded-xl border-2 border-warning bg-surface p-4" testID="health-gate">
      <Text variant="heading">{TITLES[gate.reason]}</Text>
      <Text>{GATE_MESSAGES[gate.reason]}</Text>
      {gate.reason === 'clearance_required' ? (
        confirming ? (
          <View className="gap-2">
            <Text accessibilityLiveRegion="polite">
              Confirme só se um médico liberou você para fazer exercícios físicos.
            </Text>
            <Button
              label="Confirmar liberação"
              onPress={() => repositories.healthScreenings.confirmClearance()}
            />
            <Button label="Cancelar" variant="secondary" onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <Button label="Já tenho liberação" onPress={() => setConfirming(true)} />
        )
      ) : (
        <Button
          label={gate.reason === 'consent_outdated' ? 'Ler e aceitar' : 'Responder triagem'}
          onPress={() => router.push('/screening')}
        />
      )}
    </View>
  );
}
