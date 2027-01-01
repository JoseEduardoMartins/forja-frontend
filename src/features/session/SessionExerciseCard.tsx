import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import type { Effort, SessionExercise, SessionSet } from '@/data/repositories/sessions';
import { formatPrescription, formatSet } from '@/domain/tracking/format';
import { prescriptionOf } from '@/domain/tracking/snapshot';
import type { SetValues } from '@/domain/tracking/set-validation';
import { Button, MultiChoice, SingleChoice, Text } from '@/ui';

import { SetEditForm } from './SetEditForm';

const EFFORTS = [
  { value: 'easy' as const, label: 'Leve' },
  { value: 'right' as const, label: 'Ideal' },
  { value: 'hard' as const, label: 'Pesado' },
];

export const workingSets = (e: SessionExercise) => e.sets.filter((s) => !s.isWarmup);
/** Ainda tem série a fazer e não foi pulado: pode ser a vez dele. */
export const remaining = (e: SessionExercise) =>
  !e.skipped && workingSets(e).length < e.prescription.sets;

export const valuesOf = (s: Pick<SessionSet, 'reps' | 'durationS' | 'loadKg'>): SetValues => ({
  reps: s.reps,
  durationS: s.durationS,
  loadKg: s.loadKg,
});

export type SessionExerciseCardProps = {
  exercise: SessionExercise;
  index: number;
  /** A sessão ainda está em andamento: as ações aparecem. */
  open: boolean;
  /** O editor da série atual, quando é a vez deste exercício. */
  children?: ReactNode;
  /** A sugestão de troca aberta neste exercício. */
  swapPanel?: ReactNode;
  onSkip(skipped: boolean): void;
  onSwap(): void;
  onAdjust(): void;
  onEditSet(set: SessionSet, values: SetValues): string | null;
  onEffort(effort: Effort | null, hadPain: boolean): void;
};

/**
 * Um exercício da sessão: prescrição, séries feitas (com "Corrigir"), a série atual e as ações de
 * pular, trocar e ajustar (EXE-14). Com as séries terminadas, esforço e dor, opcionais (decisão
 * 116). Cada botão diz de qual exercício é.
 */
export function SessionExerciseCard(props: SessionExerciseCardProps) {
  const { exercise, index, open } = props;
  const [editing, setEditing] = useState<string | null>(null);
  const name = exercise.exerciseNameSnapshot;
  const done = workingSets(exercise);
  const finished = done.length >= exercise.prescription.sets;
  const testID = `session-exercise-${index}`;
  const action = (label: string, suffix: string, onPress: () => void) => (
    <Button
      label={label}
      variant="secondary"
      accessibilityLabel={`${label}: ${name}`}
      onPress={onPress}
      testID={`${testID}-${suffix}`}
    />
  );

  return (
    <View className="gap-2 rounded-xl border border-border bg-surface p-4" testID={testID}>
      <Text variant="heading">{name}</Text>
      <Text testID={`${testID}-prescription`}>
        {formatPrescription(prescriptionOf(exercise.prescription))}
      </Text>
      <Text variant="caption" testID={`${testID}-count`}>
        {`${done.length} de ${exercise.prescription.sets} séries`}
      </Text>
      {exercise.skipped ? (
        <Text className="font-semibold" testID={`${testID}-skipped`}>
          Pulado nesta sessão.
        </Text>
      ) : null}

      {exercise.sets.map((set) => {
        const n = set.isWarmup ? null : done.findIndex((s) => s.id === set.id) + 1;
        const label = n === null ? 'Aquecimento' : `Série ${n}`;
        if (editing === set.id) {
          return (
            <SetEditForm
              key={set.id}
              controls={exercise.prescription}
              initial={valuesOf(set)}
              label={label}
              onSave={(values) => {
                const refused = props.onEditSet(set, values);
                if (!refused) setEditing(null);
                return refused;
              }}
              onCancel={() => setEditing(null)}
            />
          );
        }
        return (
          <View key={set.id} className="flex-row items-center justify-between gap-2">
            <Text className="flex-1" testID={`session-set-${set.id}`}>
              {`${label}: ${formatSet(valuesOf(set), exercise.prescription.loadMode)}`}
            </Text>
            {open ? (
              <Button
                label="Corrigir"
                variant="ghost"
                accessibilityLabel={`Corrigir ${label.toLowerCase()} de ${name}`}
                onPress={() => setEditing(set.id)}
                testID={`session-set-${set.id}-edit`}
              />
            ) : null}
          </View>
        );
      })}

      {props.children}

      {open && finished && done.length > 0 ? (
        <View className="gap-2 border-t border-border pt-3" testID={`${testID}-effort`}>
          <SingleChoice
            label="Como foi? (opcional)"
            options={EFFORTS}
            value={exercise.effort as Effort | null}
            onChange={(effort) =>
              props.onEffort(effort === exercise.effort ? null : effort, exercise.hadPain)
            }
            testID={`${testID}-effort`}
          />
          <MultiChoice
            label="Dor"
            options={[{ value: 'pain' as const, label: 'Senti dor' }]}
            values={exercise.hadPain ? ['pain'] : []}
            onChange={(values) =>
              props.onEffort(exercise.effort as Effort | null, values.includes('pain'))
            }
            testID={`${testID}-pain`}
          />
        </View>
      ) : null}

      {props.swapPanel}

      {open ? (
        <View className="flex-row flex-wrap gap-2">
          {exercise.skipped
            ? action('Voltar a este exercício', 'unskip', () => props.onSkip(false))
            : !finished
              ? action('Pular', 'skip', () => props.onSkip(true))
              : null}
          {exercise.sets.length === 0 ? action('Trocar', 'swap', props.onSwap) : null}
          {action('Ajustar', 'adjust', props.onAdjust)}
        </View>
      ) : null}
    </View>
  );
}
