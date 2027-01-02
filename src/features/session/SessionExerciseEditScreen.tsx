import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { SessionError } from '@/data/repositories/sessions';
import { prescriptionOf } from '@/domain/tracking/snapshot';
import type { PrescriptionErrors } from '@/domain/workout/edit';
import {
  formFromPrescription,
  parsePrescriptionForm,
  type PrescriptionForm,
} from '@/domain/workout/form';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text, TextField } from '@/ui';

import { sessionControls } from './exercises';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * "Ajustar" um exercício na sessão (decisão 118): séries, faixas, carga e descanso, só nesta
 * sessão. Os controles não mudam, porque as séries feitas foram conferidas contra eles; o treino
 * do plano muda só com "Atualizar o treino" ao concluir.
 */
export function SessionExerciseEditScreen({ id }: { id: string }) {
  const { repositories } = useLocalData();
  const found = useMemo(() => {
    for (const s of repositories.sessions.inProgress()) {
      const exercise = repositories.sessions.get(s.id)?.exercises.find((e) => e.id === id);
      if (exercise) return exercise;
    }
    return null;
  }, [repositories, id]);
  const [form, setForm] = useState<PrescriptionForm | null>(() =>
    found ? formFromPrescription(prescriptionOf(found.prescription)) : null,
  );
  const [errors, setErrors] = useState<PrescriptionErrors>({});
  const [refused, setRefused] = useState<string | null>(null);

  if (!found || !form) {
    return (
      <Screen>
        <OfflineNotice />
        <EmptyState
          title="Exercício não encontrado"
          description="O treino pode já ter terminado. Volte para Hoje."
        />
        <Button label="Voltar" onPress={close} />
      </Screen>
    );
  }
  const field = (key: keyof PrescriptionForm) => (value: string) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = () => {
    const parsed = parsePrescriptionForm(form, found.prescription.isUnilateral);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    try {
      repositories.sessions.updatePrescription(found.id, sessionControls(parsed.prescription));
    } catch (e) {
      setRefused(
        e instanceof SessionError && e.code === 'finished'
          ? 'Este treino já terminou.'
          : 'Não foi possível salvar. Tente de novo.',
      );
      return;
    }
    close();
  };

  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">{found.exerciseNameSnapshot}</Text>
      <Text variant="muted">
        Vale só para esta sessão. Ao concluir, você escolhe se leva para o treino.
      </Text>
      <TextField
        label="Séries"
        keyboardType="number-pad"
        value={form.sets}
        onChangeText={field('sets')}
        error={errors.sets}
        testID="session-edit-sets"
      />
      {form.reps ? (
        <View className="gap-2">
          <TextField
            label="Repetições, mínimo"
            keyboardType="number-pad"
            value={form.repsMin}
            onChangeText={field('repsMin')}
            error={errors.reps}
            testID="session-edit-reps-min"
          />
          <TextField
            label="Repetições, máximo"
            keyboardType="number-pad"
            value={form.repsMax}
            onChangeText={field('repsMax')}
            testID="session-edit-reps-max"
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
            testID="session-edit-seconds-min"
          />
          <TextField
            label="Tempo máximo, em segundos"
            keyboardType="number-pad"
            value={form.secondsMax}
            onChangeText={field('secondsMax')}
            testID="session-edit-seconds-max"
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
          testID="session-edit-load"
        />
      ) : null}
      <TextField
        label="Descanso, em segundos"
        keyboardType="number-pad"
        value={form.restSeconds}
        onChangeText={field('restSeconds')}
        error={errors.restSeconds}
        testID="session-edit-rest"
      />
      {refused ? (
        <Text accessibilityRole="alert" className="text-danger" testID="session-edit-error">
          {refused}
        </Text>
      ) : null}
      <Button label="Salvar" onPress={save} testID="session-edit-save" />
      <Button label="Cancelar" variant="secondary" onPress={close} testID="session-edit-cancel" />
    </Screen>
  );
}
