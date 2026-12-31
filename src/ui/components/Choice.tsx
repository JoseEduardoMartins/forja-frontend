import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { cn } from '../cn';
import { colorTokens, toRgbString } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

export type ChoiceOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
};

type OptionRowProps = {
  label: string;
  description?: string;
  kind: 'radio' | 'checkbox';
  checked: boolean;
  disabled: boolean;
  onPress(): void;
  testID?: string;
};

const MARKS = {
  radio: { on: 'radio-button-on', off: 'radio-button-off' },
  checkbox: { on: 'checkbox', off: 'square-outline' },
} as const;

/**
 * Uma opção com área de toque de 48 dp. O `Pressable` acessível junta ícone e textos num elemento
 * só para o leitor de tela, que lê o nome, a dica e o estado. A escolha aparece além da cor: o ícone muda (marcado ou
 * vazio) e a borda fica mais grossa.
 */
function OptionRow({
  label,
  description,
  kind,
  checked,
  disabled,
  onPress,
  testID,
}: OptionRowProps) {
  const { colorScheme } = useTheme();
  const tokens = colorTokens[colorScheme];
  const mark = MARKS[kind][checked ? 'on' : 'off'];
  return (
    <Pressable
      accessibilityRole={kind}
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      className={cn(
        'min-h-touch flex-row items-center gap-3 rounded-xl bg-surface px-4 py-3 active:opacity-80',
        checked ? 'border-2 border-primary' : 'border border-border',
        disabled && 'opacity-50',
      )}
    >
      <Ionicons
        name={mark}
        size={24}
        color={toRgbString(checked ? tokens.primary : tokens['muted-foreground'])}
        testID={testID && `${testID}-mark-${checked ? 'on' : 'off'}`}
      />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-semibold text-foreground">{label}</Text>
        {description ? <Text variant="caption">{description}</Text> : null}
      </View>
    </Pressable>
  );
}

type GroupProps<T extends string> = {
  /** Nome do grupo para o leitor de tela; também aparece acima das opções. */
  label: string;
  options: readonly ChoiceOption<T>[];
  /** Prefixo dos `testID` das opções: `${testID}-${value}`. */
  testID?: string;
  className?: string;
};

/**
 * Escolha de uma opção só (papel `radio`). O grupo não é `accessible`: no iOS isso juntaria as
 * opções num elemento só.
 */
export function SingleChoice<T extends string>({
  label,
  options,
  value,
  onChange,
  testID,
  className,
}: GroupProps<T> & { value: T | null | undefined; onChange(value: T): void }) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      className={cn('gap-2', className)}
    >
      <Text className="text-sm font-semibold text-foreground">{label}</Text>
      {options.map((option) => (
        <OptionRow
          key={option.value}
          kind="radio"
          label={option.label}
          description={option.description}
          checked={option.value === value}
          disabled={Boolean(option.disabled)}
          onPress={() => onChange(option.value)}
          testID={testID && `${testID}-${option.value}`}
        />
      ))}
    </View>
  );
}

/**
 * Escolha de várias opções (papel `checkbox`). Com `max`, ao chegar ao limite as opções ainda não
 * marcadas ficam desabilitadas e a dica diz por quê.
 */
export function MultiChoice<T extends string>({
  label,
  options,
  values,
  onChange,
  max,
  testID,
  className,
}: GroupProps<T> & { values: readonly T[]; onChange(values: T[]): void; max?: number }) {
  const full = max !== undefined && values.length >= max;
  const toggle = (value: T) =>
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  return (
    <View accessibilityLabel={label} className={cn('gap-2', className)}>
      <Text className="text-sm font-semibold text-foreground">{label}</Text>
      {full ? <Text variant="caption">{`Você escolheu o máximo de ${max}.`}</Text> : null}
      {options.map((option) => {
        const checked = values.includes(option.value);
        return (
          <OptionRow
            key={option.value}
            kind="checkbox"
            label={option.label}
            description={option.description}
            checked={checked}
            disabled={Boolean(option.disabled) || (full && !checked)}
            onPress={() => toggle(option.value)}
            testID={testID && `${testID}-${option.value}`}
          />
        );
      })}
    </View>
  );
}
