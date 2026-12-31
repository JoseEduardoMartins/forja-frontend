import { View } from 'react-native';

import { formatDuration, formatPrescription } from '@/domain/tracking/format';
import type { Prescription } from '@/domain/types';
import { Text } from '@/ui';

export type DayCardExercise = {
  key: string;
  name: string;
  prescription: Prescription;
  /** Orientação de carga, quando não há carga registrada (GER-22). */
  hint?: string | null;
};

/** Um dia do plano: nome, onde é, tempo estimado e os exercícios com o texto dos controles. */
export function DayCard({
  testID,
  name,
  environmentName,
  estimatedSeconds,
  exercises,
}: {
  testID: string;
  name: string;
  environmentName: string | null;
  estimatedSeconds: number | null;
  exercises: DayCardExercise[];
}) {
  const where = environmentName ?? 'Sem ambiente';
  const time = estimatedSeconds ? ` · cerca de ${formatDuration(estimatedSeconds)}` : '';
  return (
    <View className="gap-3 rounded-xl border border-border bg-surface p-4" testID={testID}>
      <View className="gap-1">
        <Text variant="heading">{name}</Text>
        <Text variant="caption" testID={`${testID}-info`}>{`${where}${time}`}</Text>
      </View>
      {exercises.length === 0 ? (
        <Text variant="muted">Nenhum exercício neste dia ainda.</Text>
      ) : (
        exercises.map((exercise, index) => (
          <View key={exercise.key} className="gap-0.5" testID={`${testID}-exercise-${index}`}>
            <Text>{exercise.name}</Text>
            <Text variant="caption">{formatPrescription(exercise.prescription)}</Text>
            {exercise.hint ? <Text variant="caption">{exercise.hint}</Text> : null}
          </View>
        ))
      )}
    </View>
  );
}
