import { ActivityIndicator, Pressable } from 'react-native';
import type { PressableProps } from 'react-native';

import { cn } from '../cn';
import { Text } from './Text';

const containerVariants = {
  primary: 'bg-primary',
  secondary: 'bg-surface-muted border border-border',
  ghost: 'bg-transparent',
  danger: 'bg-danger',
} as const;

const labelVariants = {
  primary: 'text-primary-foreground',
  secondary: 'text-foreground',
  ghost: 'text-primary',
  danger: 'text-danger-foreground',
} as const;

export type ButtonVariant = keyof typeof containerVariants;

export type ButtonProps = Omit<PressableProps, 'children'> & {
  label: string;
  variant?: ButtonVariant;
  loading?: boolean;
  className?: string;
};

/** Botão com área de toque mínima de 48 dp e rótulo para leitor de tela. */
export function Button({
  label,
  variant = 'primary',
  loading = false,
  disabled,
  className,
  accessibilityLabel,
  accessibilityState,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled) || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ ...accessibilityState, disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      className={cn(
        'min-h-touch min-w-touch flex-row items-center justify-center gap-2 rounded-xl px-5 py-3 active:opacity-80',
        containerVariants[variant],
        isDisabled && 'opacity-50',
        className,
      )}
      {...rest}
    >
      {loading ? <ActivityIndicator className={labelVariants[variant]} /> : null}
      <Text className={cn('text-base font-semibold', labelVariants[variant])}>{label}</Text>
    </Pressable>
  );
}
