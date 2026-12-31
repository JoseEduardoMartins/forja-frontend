import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { rowPrescription } from '@/data/repositories/plans';
import {
  LastControlError,
  PRESCRIPTION_LIMITS,
  type Control,
  type PrescriptionErrors,
} from '@/domain/workout/edit';
import {
  formFromPrescription,
  parsePrescriptionForm,
  toggleControl,
  type PrescriptionForm,
} from '@/domain/workout/form';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, MultiChoice, Screen, Text, TextField } from '@/ui';

const close = () => (router.canGoBack() ? router.back() : router.replace('/workout'));

const CONTROL_OPTIONS = [
  { value: 'reps' as const, label: 'Repetições' },
  { value: 'time' as const, label: 'Tempo' },
  { value: 'load' as const, label: 'Carga' },
];
const LAST_CONTROL = 'Repetições ou tempo precisa ficar ligado.';

/**
 * Editar um exercício do treino (seção 8, item 5): séries, faixas, carga, descanso, notas, os
 * controles e a trava. Vale só para este treino; o catálogo não muda (CTL-07). Os limites são os
 * do banco (TRN-07).
 */
export function ExerciseEditScreen({ id }: { id: string }) {
  const { repositories, userId } = useLocalData();
  const found = useMemo(() => {
    const active = repositories.plans.active();
    const row = active?.workouts.flatMap((w) => w.exercises).find((e) => e.id === id);
    const exercise =
      row &&
      repositories.catalog
        .domainCatalog({ ownerId: userId, includeInactive: true })
        .exercises.find((e) => e.id === row.exerciseId);
    return row ? { row, exercise } : null;
  }, [repositories, userId, id]);

  const [form, setForm] = useState<PrescriptionForm | null>(() =>
    found
      ? formFromPrescription(rowPrescription(found.row, found.exercise?.isUnilateral ?? false))
      : null,
  );
  const [notes, setNotes] = useState(found?.row.notes ?? '');
  const [locked, setLocked] = useState(found?.row.isLocked ?? false);
  const [errors, setErrors] = useState<PrescriptionErrors & { notes?: string }>({});
  const [controlError, setControlError] = useState<string | null>(null);

  if (!found || !form) {
    return (
      <Screen>
        <EmptyState
          title="Exercício não encontrado"
          description="Ele pode ter saído do treino. Volte para Meu treino."
        />
        <Button label="Voltar" onPress={close} />
      </Screen>
    );
  }
  const { row, exercise } = found;
  const catalogLoadMode = exercise?.loadMode ?? 'total';
  const field = (key: keyof PrescriptionForm) => (value: string) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  const changeControls = (values: Control[]) => {
    const all: Control[] = ['reps', 'time', 'load'];
    const current = all.filter((c) =>
      c === 'reps' ? form.reps : c === 'time' ? form.time : form.load,
    );
    const changed = all.find((c) => current.includes(c) !== values.includes(c));
    if (!changed) return;
    try {
      setForm(toggleControl(form, changed, values.includes(changed), catalogLoadMode));
      setControlError(null);
    } catch (error) {
      if (!(error instanceof LastControlError)) throw error;
      setControlError(LAST_CONTROL);
    }
  };

  const save = () => {
    const parsed = parsePrescriptionForm(form, exercise?.isUnilateral ?? false);
    const notesError =
      notes.length > PRESCRIPTION_LIMITS.notes.max
        ? `Use até ${PRESCRIPTION_LIMITS.notes.max} caracteres.`
        : undefined;
    if (!parsed.ok || notesError) {
      setErrors({ ...(parsed.ok ? {} : parsed.errors), notes: notesError });
      return;
    }
    repositories.plans.updateExercise(row.id, {
      prescription: parsed.prescription,
      notes: notes.trim() === '' ? null : notes,
    });
    if (locked !== row.isLocked) repositories.plans.setLocked(row.id, locked);
    close();
  };

  const on: Control[] = [
    ...(form.reps ? ['reps' as const] : []),
    ...(form.time ? ['time' as const] : []),
    ...(form.load ? ['load' as const] : []),
  ];
  return (
    <Screen scroll>
      <Text variant="title">{exercise?.name ?? 'Exercício'}</Text>
      <Text variant="muted">As mudanças valem só para este treino.</Text>
      <TextField
        label="Séries"
        keyboardType="number-pad"
        value={form.sets}
        onChangeText={field('sets')}
        error={errors.sets}
        testID="edit-sets"
      />
      <MultiChoice
        label="O que registrar"
        options={CONTROL_OPTIONS}
        values={on}
        onChange={changeControls}
        testID="edit-controls"
      />
      {controlError || errors.controls ? (
        <Text accessibilityRole="alert" testID="edit-controls-error">
          {controlError ?? errors.controls}
        </Text>
      ) : null}
      {form.reps ? (
        <View className="gap-2">
          <TextField
            label="Repetições, mínimo"
            keyboardType="number-pad"
            value={form.repsMin}
            onChangeText={field('repsMin')}
            error={errors.reps}
            testID="edit-reps-min"
          />
          <TextField
            label="Repetições, máximo"
            keyboardType="number-pad"
            value={form.repsMax}
            onChangeText={field('repsMax')}
            testID="edit-reps-max"
          />
        </View>
      ) : null}
      {form.time ? (
        <View className="gap-2">
          <TextField
            label="Tempo mínimo, em segundos"
            keyboardType="number-pad"
            value={form.secondsMin}
            onChangeText={field('secondsMin')}
            error={errors.seconds}
            testID="edit-seconds-min"
          />
          <TextField
            label="Tempo máximo, em segundos"
            keyboardType="number-pad"
            value={form.secondsMax}
            onChangeText={field('secondsMax')}
            testID="edit-seconds-max"
          />
        </View>
      ) : null}
      {form.load ? (
        <TextField
          label="Carga, em kg"
          hint="Deixe vazio para decidir na hora."
          keyboardType="decimal-pad"
          value={form.loadKg}
          onChangeText={field('loadKg')}
          error={errors.loadKg}
          testID="edit-load"
        />
      ) : null}
      <TextField
        label="Descanso, em segundos"
        keyboardType="number-pad"
        value={form.restSeconds}
        onChangeText={field('restSeconds')}
        error={errors.restSeconds}
        testID="edit-rest"
      />
      <TextField
        label="Notas"
        multiline
        value={notes}
        onChangeText={setNotes}
        error={errors.notes}
        testID="edit-notes"
      />
      <MultiChoice
        label="Ao gerar de novo"
        options={[
          {
            value: 'locked' as const,
            label: 'Travar este exercício',
            description: 'Continua no treino, se ainda for possível no ambiente.',
          },
        ]}
        values={locked ? ['locked'] : []}
        onChange={(values) => setLocked(values.includes('locked'))}
        testID="edit-lock"
      />
      <Button label="Salvar" onPress={save} testID="edit-save" />
      <Button label="Cancelar" variant="secondary" onPress={close} testID="edit-cancel" />
    </Screen>
  );
}
