import { router } from 'expo-router';
import { View } from 'react-native';

import { ENVIRONMENT_TYPE_NAMES, type EnvironmentType } from '@/domain/environment/form';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, Text } from '@/ui';

/** No Perfil: os ambientes, o padrão primeiro, e o botão para cadastrar outro. */
export function EnvironmentsSection() {
  const { repositories } = useLocalData();
  const environments = repositories.environments.list();
  return (
    <View className="gap-3" testID="environments-section">
      <Text variant="heading" accessibilityRole="header">
        Meus ambientes
      </Text>
      {environments.length === 0 ? (
        <Text>Nenhum ambiente cadastrado.</Text>
      ) : (
        environments.map((env) => {
          const kind = ENVIRONMENT_TYPE_NAMES[env.type as EnvironmentType];
          const label = env.isDefault ? `${env.name} (padrão)` : env.name;
          return (
            <Button
              key={env.id}
              label={label}
              variant="secondary"
              accessibilityHint={`${kind}. Toque para editar.`}
              onPress={() => router.push({ pathname: '/environment/[id]', params: { id: env.id } })}
              testID={`environment-${env.id}`}
            />
          );
        })
      )}
      <Button
        label="Adicionar ambiente"
        variant="secondary"
        onPress={() => router.push({ pathname: '/environment/[id]', params: { id: 'new' } })}
        testID="environment-add"
      />
    </View>
  );
}
