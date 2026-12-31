import { router } from 'expo-router';
import { View } from 'react-native';

import { generationGate } from '@/domain/profile/screening';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

import { createManualPlan } from './actions';

/**
 * Sem plano ativo: "Gerar meu treino" abre a prévia (decisão 85). Com a geração bloqueada pela
 * triagem, só "Montar meu treino", com dias vazios para preencher (decisão 90).
 */
export function StartPlanCard() {
  const { repositories } = useLocalData();
  const gate = generationGate(repositories.healthScreenings.status());
  return (
    <View className="gap-3 rounded-xl border border-border bg-surface p-4" testID="start-plan">
      <Text variant="heading">Você ainda não tem um treino</Text>
      {gate.allowed ? (
        <>
          <Text>
            Geramos um plano com o que existe no seu ambiente. Você confere antes de usar.
          </Text>
          <Button
            label="Gerar meu treino"
            testID="plan-generate"
            onPress={() => router.push('/plan-preview')}
          />
        </>
      ) : (
        <>
          <Text>
            Enquanto a geração estiver bloqueada, você pode montar o treino escolhendo os
            exercícios.
          </Text>
          <Button
            label="Montar meu treino"
            testID="plan-manual"
            onPress={() => {
              createManualPlan(repositories);
              router.push('/workout');
            }}
          />
        </>
      )}
    </View>
  );
}
