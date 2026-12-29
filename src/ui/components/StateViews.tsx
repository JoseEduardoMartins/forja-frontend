import { ActivityIndicator, View } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';

type MessageProps = {
  title: string;
  description?: string;
};

/** Estado de carregamento, anunciado ao leitor de tela. */
export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      className="flex-1 items-center justify-center gap-3"
    >
      <ActivityIndicator size="large" className="text-primary" />
      <Text variant="muted">{label}</Text>
    </View>
  );
}

/** Estado vazio com ação opcional. */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: MessageProps & { actionLabel?: string; onAction?: () => void }) {
  return (
    <View className="flex-1 items-center justify-center gap-3 px-4">
      <Text variant="heading" className="text-center">
        {title}
      </Text>
      {description ? (
        <Text variant="muted" className="text-center">
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

/** Estado de erro com botão de tentar de novo. */
export function ErrorState({
  title = 'Algo deu errado',
  description,
  onRetry,
}: Partial<MessageProps> & { onRetry?: () => void }) {
  return (
    <View className="flex-1 items-center justify-center gap-3 px-4">
      {/* Título e descrição formam um só alerta para o leitor de tela; o botão fica fora, focável sozinho. */}
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        className="items-center gap-3"
      >
        <Text variant="heading" className="text-center">
          {title}
        </Text>
        {description ? (
          <Text variant="muted" className="text-center">
            {description}
          </Text>
        ) : null}
      </View>
      {onRetry ? <Button label="Tentar de novo" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}
