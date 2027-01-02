import { View } from 'react-native';

import { formatPrescription } from '@/domain/tracking/format';
import type { Prescription } from '@/domain/types';
import { Button, Text } from '@/ui';

export type ExerciseCardProps = {
  id: string;
  name: string;
  prescription: Prescription;
  notes: string | null;
  isLocked: boolean;
  /** Bloqueado pela pessoa: continua no treino, marcado, com a opção de trocar (decisão 93). */
  isBlocked: boolean;
  /** O alerta do objeto da casa (AMB-16), quando o exercício pode usar um. */
  safetyWarning: string | null;
  isFirst: boolean;
  isLast: boolean;
  onEdit(): void;
  onMove(direction: 'up' | 'down'): void;
  onSwap(): void;
  onDuplicate(): void;
  onRemove(): void;
};

/**
 * Um exercício em Meu treino: nome, o texto dos controles, notas, trava, alerta do objeto da casa e
 * as ações. "Subir" e "Descer" funcionam com leitor de tela (decisão 88); cada botão diz de qual
 * exercício é.
 */
export function ExerciseCard(props: ExerciseCardProps) {
  const { id, name } = props;
  const action = (label: string, suffix: string, onPress: () => void, disabled = false) => (
    <Button
      label={label}
      variant="secondary"
      accessibilityLabel={`${label}: ${name}`}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      testID={`exercise-${id}-${suffix}`}
    />
  );
  return (
    <View
      className="gap-2 rounded-xl border border-border bg-surface-muted p-3"
      testID={`exercise-${id}`}
    >
      <Text className="text-base font-semibold text-foreground" testID={`exercise-${id}-name`}>
        {name}
      </Text>
      <Text variant="caption" testID={`exercise-${id}-controls`}>
        {formatPrescription(props.prescription)}
      </Text>
      {props.notes ? <Text variant="caption">{props.notes}</Text> : null}
      {props.isLocked ? (
        <Text variant="caption" testID={`exercise-${id}-locked`}>
          Travado: continua ao gerar de novo.
        </Text>
      ) : null}
      {props.isBlocked ? (
        <Text testID={`exercise-${id}-blocked`}>
          Você bloqueou este exercício. Ele fica aqui até você trocar.
        </Text>
      ) : null}
      {props.safetyWarning ? (
        <View
          className="rounded-lg border-2 border-warning p-2"
          accessibilityRole="alert"
          testID={`exercise-${id}-safety`}
        >
          <Text>{props.safetyWarning}</Text>
        </View>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {action('Editar', 'edit', props.onEdit)}
        {action('Subir', 'up', () => props.onMove('up'), props.isFirst)}
        {action('Descer', 'down', () => props.onMove('down'), props.isLast)}
        {action('Trocar', 'swap', props.onSwap)}
        {action('Duplicar', 'duplicate', props.onDuplicate)}
        {action('Remover', 'remove', props.onRemove)}
      </View>
    </View>
  );
}
