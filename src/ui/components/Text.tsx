import { Text as NativeText } from 'react-native';
import type { TextProps as NativeTextProps } from 'react-native';

import { cn } from '../cn';

const variants = {
  title: 'text-3xl font-bold text-foreground',
  heading: 'text-xl font-semibold text-foreground',
  body: 'text-base text-foreground',
  muted: 'text-base text-muted-foreground',
  caption: 'text-sm text-muted-foreground',
} as const;

export type TextVariant = keyof typeof variants;

export type TextProps = NativeTextProps & {
  variant?: TextVariant;
  className?: string;
};

/** Texto com as variantes do tema. Respeita o tamanho de fonte do sistema. */
export function Text({ variant = 'body', className, accessibilityRole, ...rest }: TextProps) {
  const role =
    accessibilityRole ?? (variant === 'title' || variant === 'heading' ? 'header' : undefined);
  return (
    <NativeText accessibilityRole={role} className={cn(variants[variant], className)} {...rest} />
  );
}
