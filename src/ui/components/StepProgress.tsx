import { View } from 'react-native';

import { Text } from './Text';

/** "Passo 3 de 11" em texto e numa barra com papel de progresso para o leitor de tela. */
export function StepProgress({ current, total }: { current: number; total: number }) {
  const text = `Passo ${current} de ${total}`;
  return (
    <View className="gap-1">
      <Text variant="caption">{text}</Text>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Progresso do questionário"
        accessibilityValue={{ min: 1, max: total, now: current, text }}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        <View
          className="h-2 rounded-full bg-primary"
          style={{ width: `${(current / total) * 100}%` }}
        />
      </View>
    </View>
  );
}
