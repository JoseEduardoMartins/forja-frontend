import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  CUSTOM_EXERCISE_LIMITS,
  emptyCustomForm,
  formFromExercise,
  parseCustomExercise,
  toggleMuscle,
  type CustomExerciseField,
  type CustomExerciseForm,
} from '@/domain/catalog/custom';
import { BODY_AREAS } from '@/domain/profile/preferences';
import type { EquipmentCategory } from '@/domain/types';
import { CATEGORY_TEXT } from '@/features/environments/labels';
import { BODY_AREA_LABELS } from '@/features/onboarding/labels';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, MultiChoice, Screen, SingleChoice, Text, TextField } from '@/ui';

import {
  CONTROL_CHOICES,
  DIFFICULTY_CHOICES,
  IMPACT_CHOICES,
  LOAD_MODE_CHOICES,
  PATTERN_CHOICES,
} from './labels';

const SAVE_ERROR = 'Não foi possível salvar. Confira os campos e tente de novo.';
const close = () => (router.canGoBack() ? router.back() : router.replace('/catalog'));

/**
 * Criar ou editar um exercício próprio (`id` = 'new' para um novo), com os campos da decisão 92.
 * Sem equipamento marcado, o exercício é de corpo e chão.
 */
export function CustomExerciseScreen({ id }: { id: string }) {
  const { repositories } = useLocalData();
  const repo = repositories.customExercises;
  const isNew = id === 'new';
  const existing = isNew ? null : repo.get(id);
  const [form, setForm] = useState<CustomExerciseForm>(() =>
    existing ? formFromExercise(existing) : emptyCustomForm(),
  );
  const [errors, setErrors] = useState<Partial<Record<CustomExerciseField, string>>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!isNew && !existing) {
    return (
      <Screen>
        <EmptyState title="Exercício não encontrado" description="Ele pode ter sido excluído." />
        <Button label="Voltar" variant="secondary" onPress={close} />
      </Screen>
    );
  }

  const catalog = repositories.catalog.domainCatalog();
  const muscles = [...catalog.muscleGroups]
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map((m) => ({ value: m.id, label: m.name }));
  const categories = (Object.keys(CATEGORY_TEXT) as EquipmentCategory[])
    .map((category) => ({
      category,
      items: catalog.equipment
        .filter((e) => e.category === category)
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    }))
    .filter((group) => group.items.length > 0);
  const controls = (['reps', 'time', 'load'] as const).filter((c) =>
    c === 'reps' ? form.reps : c === 'time' ? form.time : form.load,
  );
  const update = (patch: Partial<CustomExerciseForm>) => setForm((f) => ({ ...f, ...patch }));
  const setRole = (role: 'primary' | 'secondary', values: string[]) => {
    const current = role === 'primary' ? form.primaryMuscleIds : form.secondaryMuscleIds;
    const changed = [
      ...values.filter((v) => !current.includes(v)),
      ...current.filter((v) => !values.includes(v)),
    ];
    setForm((f) => changed.reduce((acc, muscleId) => toggleMuscle(acc, muscleId, role), f));
  };

  const save = () => {
    const parsed = parseCustomExercise(form);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    try {
      if (existing) repo.update(existing.id, parsed.draft);
      else repo.create(parsed.draft);
      close();
    } catch {
      setSaveError(SAVE_ERROR);
    }
  };

  return (
    <Screen scroll>
      <Text variant="title">{isNew ? 'Novo exercício' : 'Editar exercício'}</Text>
      <Text variant="muted">
        O treino gerado não usa exercícios próprios: você os adiciona ao treino.
      </Text>
      <TextField
        label="Nome"
        value={form.name}
        onChangeText={(name) => update({ name })}
        maxLength={CUSTOM_EXERCISE_LIMITS.name}
        error={errors.name}
        testID="custom-name"
      />
      <TextField
        label="Como fazer (opcional)"
        value={form.instructions}
        onChangeText={(instructions) => update({ instructions })}
        multiline
        maxLength={CUSTOM_EXERCISE_LIMITS.instructions}
        error={errors.instructions}
        testID="custom-instructions"
      />
      <SingleChoice
        label="Padrão de movimento"
        options={PATTERN_CHOICES}
        value={form.movementPattern}
        onChange={(movementPattern) => update({ movementPattern })}
        testID="custom-pattern"
      />
      <FieldError message={errors.movementPattern} testID="custom-pattern-error" />
      <SingleChoice
        label="Dificuldade"
        options={DIFFICULTY_CHOICES}
        value={form.difficulty}
        onChange={(difficulty) => update({ difficulty })}
        testID="custom-difficulty"
      />
      <FieldError message={errors.difficulty} testID="custom-difficulty-error" />
      <SingleChoice
        label="Impacto"
        options={IMPACT_CHOICES}
        value={form.impact}
        onChange={(impact) => update({ impact })}
        testID="custom-impact"
      />
      <FieldError message={errors.impact} testID="custom-impact-error" />
      <MultiChoice
        label="Músculos principais"
        options={muscles}
        values={form.primaryMuscleIds}
        onChange={(values) => setRole('primary', values)}
        testID="custom-primary"
      />
      <FieldError message={errors.muscles} testID="custom-muscles-error" />
      <MultiChoice
        label="Músculos secundários (opcional)"
        options={muscles}
        values={form.secondaryMuscleIds}
        onChange={(values) => setRole('secondary', values)}
        testID="custom-secondary"
      />
      <MultiChoice
        label="O que registrar"
        options={CONTROL_CHOICES}
        values={controls}
        onChange={(values) =>
          update({
            reps: values.includes('reps'),
            time: values.includes('time'),
            load: values.includes('load'),
          })
        }
        testID="custom-controls"
      />
      <FieldError message={errors.controls} testID="custom-controls-error" />
      {form.load ? (
        <SingleChoice
          label="O que a carga significa"
          options={LOAD_MODE_CHOICES}
          value={form.loadMode}
          onChange={(loadMode) => update({ loadMode })}
          testID="custom-load-mode"
        />
      ) : null}
      <View className="gap-3">
        <Text variant="heading">Equipamentos</Text>
        <Text variant="caption">
          Marque tudo o que o exercício usa. Sem nada marcado, ele usa só o corpo e o chão.
        </Text>
        {categories.map(({ category, items }) => (
          <MultiChoice
            key={category}
            label={CATEGORY_TEXT[category].label}
            options={items.map((e) => ({ value: e.id, label: e.name }))}
            values={form.equipmentIds.filter((eid) => items.some((e) => e.id === eid))}
            onChange={(values) =>
              update({
                equipmentIds: [
                  ...form.equipmentIds.filter((eid) => !items.some((e) => e.id === eid)),
                  ...values,
                ],
              })
            }
            testID="custom-equipment"
          />
        ))}
      </View>
      <MultiChoice
        label="Evitar com dor ou limitação em (opcional)"
        options={BODY_AREAS.map((area) => ({ value: area, label: BODY_AREA_LABELS[area] }))}
        values={form.avoidAreas}
        onChange={(avoidAreas) => update({ avoidAreas })}
        testID="custom-avoid"
      />
      <FieldError message={saveError ?? undefined} testID="custom-save-error" />
      <Button label="Salvar" onPress={save} testID="custom-save" />
      <Button label="Cancelar" variant="ghost" onPress={close} testID="custom-cancel" />
    </Screen>
  );
}

function FieldError({ message, testID }: { message?: string; testID: string }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" className="font-semibold text-danger" testID={testID}>
      {message}
    </Text>
  );
}
