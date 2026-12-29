import { TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';

import { cn } from '../cn';
import { Text } from './Text';

export type TextFieldProps = Omit<TextInputProps, 'placeholderTextColor'> & {
  label: string;
  /** Mensagem de erro: aparece abaixo do campo e é anunciada pelo leitor de tela. */
  error?: string;
  hint?: string;
  className?: string;
};

/**
 * Campo de texto com rótulo visível, área de toque de 48 dp e erro anunciado ao leitor de tela. O
 * erro não depende só de cor: há texto e a borda muda de espessura.
 */
export function TextField({
  label,
  error,
  hint,
  className,
  accessibilityHint,
  editable = true,
  ...rest
}: TextFieldProps) {
  const description = error ?? hint;
  return (
    <View className={cn('gap-1', className)}>
      <Text className="text-sm font-semibold text-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint ?? description}
        accessibilityState={{ disabled: !editable }}
        editable={editable}
        className={cn(
          'min-h-touch rounded-xl bg-surface px-4 py-3 text-base text-foreground',
          error ? 'border-2 border-danger' : 'border border-border',
          !editable && 'opacity-50',
        )}
        {...rest}
      />
      {error ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          className="text-sm text-danger"
        >
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption">{hint}</Text>
      ) : null}
    </View>
  );
}
