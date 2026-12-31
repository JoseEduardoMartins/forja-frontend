import { router } from 'expo-router';
import { View } from 'react-native';

import { isConsentCurrent } from '@/domain/profile/consent';
import { formatDate, localDate } from '@/domain/time/dates';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

/** No Perfil: a situação da triagem e o botão para responder ou refazer. */
export function HealthSection() {
  const { repositories } = useLocalData();
  const latest = repositories.healthScreenings.latest();
  const lines: string[] = [];
  if (!latest) {
    lines.push('Você ainda não respondeu à triagem de saúde.');
  } else {
    lines.push(`Triagem respondida em ${formatDate(localDate(latest.createdAt))}.`);
    if (latest.needsClearance) {
      lines.push(
        latest.clearanceConfirmedAt
          ? `Liberação médica confirmada em ${formatDate(localDate(latest.clearanceConfirmedAt))}.`
          : 'Aguardando liberação médica.',
      );
    }
    if (!isConsentCurrent(latest.consentVersion)) {
      lines.push('O termo sobre os dados de saúde mudou: responda de novo para aceitar.');
    }
  }
  return (
    <View className="gap-3">
      <Text variant="heading">Saúde</Text>
      {lines.map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      <Button
        label={latest ? 'Refazer triagem' : 'Responder triagem'}
        variant="secondary"
        onPress={() => router.push('/screening')}
      />
    </View>
  );
}
