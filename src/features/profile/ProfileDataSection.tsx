import { router } from 'expo-router';
import { View } from 'react-native';

import { formatDecimal } from '@/domain/onboarding/validate';
import { ageOn } from '@/domain/profile/age';
import { formatKg } from '@/domain/tracking/format';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

/** No Perfil: os dados, o peso atual e os atalhos para editar dados e preferências (decisão 152). */
export function ProfileDataSection() {
  const { repositories, today } = useLocalData();
  const profile = repositories.profile.get();
  const weight = repositories.measurements.current();
  const lines = [
    profile?.name && profile.birthDate
      ? `${profile.name}, ${ageOn(profile.birthDate, today())} anos`
      : profile?.name,
    profile?.heightCm != null ? `Altura: ${formatDecimal(profile.heightCm)} cm` : null,
    weight ? `Peso: ${formatKg(weight.weightKg)}` : null,
  ].filter((line): line is string => Boolean(line));
  return (
    <View className="gap-3" testID="profile-data-section">
      <Text variant="heading">Seus dados</Text>
      {lines.map((line, i) => (
        <Text key={line} testID={`profile-data-${i}`}>
          {line}
        </Text>
      ))}
      <Button
        label="Editar dados"
        variant="secondary"
        onPress={() => router.push('/profile-data')}
        testID="profile-edit"
      />
      <Button
        label="Preferências de treino"
        variant="secondary"
        onPress={() => router.push('/preferences')}
        testID="preferences-edit"
      />
    </View>
  );
}
