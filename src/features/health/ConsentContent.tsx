import { View } from 'react-native';

import { CONSENT_VERSION, HEALTH_CONSENT_TEXT } from '@/domain/profile/consent';
import { Text } from '@/ui';

/** O texto do consentimento dos dados de saúde, com a versão (decisão 71). */
export function ConsentContent() {
  return (
    <View className="gap-3">
      {HEALTH_CONSENT_TEXT.map((paragraph) => (
        <Text key={paragraph}>{paragraph}</Text>
      ))}
      <Text variant="caption">{`Versão do termo: ${CONSENT_VERSION}`}</Text>
      <Text variant="muted">
        Se não aceitar, nada de saúde é guardado e o app não gera treinos automaticamente. Você pode
        aceitar depois, no Perfil.
      </Text>
    </View>
  );
}
