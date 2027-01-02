import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { PreferencesEdit } from '@/data/repositories/profile-edit';
import { PREFERENCE_LIMITS } from '@/domain/profile/preferences';
import {
  DAY_CHOICES,
  DURATION_CHOICES,
  GOAL_OPTIONS,
  LEVEL_OPTIONS,
  STYLE_OPTIONS,
} from '@/features/onboarding/labels';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, MultiChoice, Screen, SingleChoice, Text } from '@/ui';

const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

/**
 * Preferências de treino e nível pelo Perfil (decisão 152). Salvar não troca o plano: se algo
 * mudou, um aviso sugere gerar um treino novo em Meu treino.
 */
export function PreferencesScreen() {
  const { repositories } = useLocalData();
  const muscles = useMemo(
    () => repositories.catalog.muscleGroups().map((m) => ({ value: m.id, label: m.name })),
    [repositories],
  );
  const [edit, setEdit] = useState<Partial<PreferencesEdit>>(() => {
    const p = repositories.preferences.get();
    const level = repositories.profile.get()?.experienceLevel;
    return {
      ...(p && {
        goal: p.goal,
        daysPerWeek: p.daysPerWeek,
        sessionMinutes: p.sessionMinutes,
        trainingStyle: p.trainingStyle,
        priorityMuscleIds: p.priorityMuscleIds,
      }),
      ...(level && { experienceLevel: level }),
    } as Partial<PreferencesEdit>;
  });
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<PreferencesEdit>) => setEdit((e) => ({ ...e, ...patch }));
  const complete =
    edit.goal &&
    edit.experienceLevel &&
    edit.daysPerWeek &&
    edit.sessionMinutes &&
    edit.trainingStyle
      ? ({ priorityMuscleIds: [], ...edit } as PreferencesEdit)
      : null;

  if (saved) {
    return (
      <Screen>
        <Text variant="title">Preferências salvas</Text>
        <Text accessibilityRole="alert" testID="preferences-notice">
          Seu treino atual continua o mesmo. Para usar as novas preferências, gere um treino novo em
          Meu treino.
        </Text>
        <Button
          label="Ir para Meu treino"
          onPress={() => router.replace('/workout')}
          testID="preferences-to-workout"
        />
        <Button label="Fechar" variant="secondary" onPress={close} testID="preferences-close" />
      </Screen>
    );
  }

  const save = () => {
    if (!complete) return;
    const { changed } = repositories.profileEditor.savePreferences(complete);
    if (changed) setSaved(true);
    else close();
  };

  return (
    <Screen scroll>
      <Text variant="title">Preferências de treino</Text>
      <View className="gap-4">
        <SingleChoice
          label="Objetivo"
          options={GOAL_OPTIONS}
          value={edit.goal}
          onChange={(goal) => set({ goal })}
          testID="goal"
        />
        <SingleChoice
          label="Experiência"
          options={LEVEL_OPTIONS}
          value={edit.experienceLevel}
          onChange={(experienceLevel) => set({ experienceLevel })}
          testID="level"
        />
        <SingleChoice
          label="Dias por semana"
          options={DAY_CHOICES}
          value={edit.daysPerWeek !== undefined ? String(edit.daysPerWeek) : undefined}
          onChange={(v) => set({ daysPerWeek: Number(v) })}
          testID="days"
        />
        <SingleChoice
          label="Duração do treino"
          options={DURATION_CHOICES}
          value={edit.sessionMinutes !== undefined ? String(edit.sessionMinutes) : undefined}
          onChange={(v) => set({ sessionMinutes: Number(v) })}
          testID="duration"
        />
        <SingleChoice
          label="Estilo de treino"
          options={STYLE_OPTIONS}
          value={edit.trainingStyle}
          onChange={(trainingStyle) => set({ trainingStyle })}
          testID="style"
        />
        <MultiChoice
          label="Músculos prioritários (opcional)"
          options={muscles}
          values={edit.priorityMuscleIds ?? []}
          onChange={(priorityMuscleIds) => set({ priorityMuscleIds })}
          max={PREFERENCE_LIMITS.priorityMuscles}
          testID="priority"
        />
      </View>
      <Button label="Salvar" onPress={save} disabled={!complete} testID="preferences-save" />
      <Button label="Cancelar" variant="secondary" onPress={close} testID="preferences-cancel" />
    </Screen>
  );
}
