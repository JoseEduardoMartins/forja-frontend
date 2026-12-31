import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PATTERN_LABELS } from '@/domain/generator/labels';
import { BODY_AREA_LABELS } from '@/features/onboarding/labels';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text } from '@/ui';

import { DIFFICULTY_LABELS, IMPACT_LABELS } from './labels';

const close = () => (router.canGoBack() ? router.back() : router.replace('/catalog'));

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Um exercício do catálogo: o que trabalha, do que precisa e o que evitar. Favoritar e bloquear
 * valem para o gerador (6.2); bloquear não tira o exercício de um treino (decisão 93). Nos
 * exercícios próprios, editar e excluir (decisão 101), com confirmação.
 */
export function CatalogExerciseScreen({ id }: { id: string }) {
  const { repositories, userId } = useLocalData();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const catalog = repositories.catalog.domainCatalog({ ownerId: userId });
  const exercise = catalog.exercises.find((e) => e.id === id);

  if (!exercise) {
    return (
      <Screen>
        <EmptyState title="Exercício não encontrado" description="Ele pode ter sido excluído." />
        <Button label="Voltar" variant="secondary" onPress={close} />
      </Screen>
    );
  }

  const isOwn = repositories.catalog.customExerciseIds(userId).includes(id);
  const preference = repositories.exercisePreferences.of(id);
  const muscleName = (muscleId: string) =>
    catalog.muscleGroups.find((m) => m.id === muscleId)?.name ?? muscleId;
  const equipmentName = (equipmentId: string) =>
    catalog.equipment.find((e) => e.id === equipmentId)?.name ?? equipmentId;
  const byRole = (role: 'primary' | 'secondary') =>
    exercise.muscles
      .filter((m) => m.role === role)
      .map((m) => muscleName(m.muscleGroupId))
      .join(', ');
  const options = exercise.equipmentOptions.map((option) =>
    option.map((r) => equipmentName(r.equipmentId)).join(' + '),
  );

  const remove = () => {
    repositories.customExercises.remove(id);
    close();
  };

  return (
    <Screen scroll>
      <Text variant="title">{exercise.name}</Text>
      {isOwn ? (
        <Text variant="caption" testID="exercise-own">
          Meu exercício: o treino gerado não o usa; adicione você mesmo.
        </Text>
      ) : null}
      <Text testID="exercise-status">
        {preference === 'favorite'
          ? 'Favorito: aparece mais ao gerar o treino.'
          : preference === 'blocked'
            ? 'Bloqueado: o treino gerado não usa. Se já estiver no treino, continua lá, marcado.'
            : 'Sem marca.'}
      </Text>
      {exercise.instructions ? <Text>{exercise.instructions}</Text> : null}
      <View className="gap-1" testID="exercise-facts">
        <Text>{`Movimento: ${capitalize(PATTERN_LABELS[exercise.movementPattern])}`}</Text>
        <Text>{`Dificuldade: ${DIFFICULTY_LABELS[exercise.difficulty]}`}</Text>
        <Text>{`Impacto: ${IMPACT_LABELS[exercise.impact]}`}</Text>
        <Text>{`Principais: ${byRole('primary') || 'nenhum'}`}</Text>
        {byRole('secondary') ? <Text>{`Secundários: ${byRole('secondary')}`}</Text> : null}
        <Text testID="exercise-equipment">
          {options.length === 0
            ? 'Precisa de: só o corpo e o chão.'
            : options.length === 1
              ? `Precisa de: ${options[0]}.`
              : `Precisa de uma destas opções: ${options.join('; ')}.`}
        </Text>
        {exercise.contraindications.length ? (
          <Text testID="exercise-avoid">
            {`Evite com dor ou limitação em: ${exercise.contraindications
              .map((a) => BODY_AREA_LABELS[a as keyof typeof BODY_AREA_LABELS] ?? a)
              .join(', ')
              .toLowerCase()}.`}
          </Text>
        ) : null}
      </View>
      <Button
        label={preference === 'favorite' ? 'Tirar dos favoritos' : 'Favoritar'}
        variant="secondary"
        onPress={() =>
          repositories.exercisePreferences.set(id, preference === 'favorite' ? null : 'favorite')
        }
        testID="exercise-favorite"
      />
      <Button
        label={preference === 'blocked' ? 'Desbloquear' : 'Bloquear'}
        variant="secondary"
        onPress={() =>
          repositories.exercisePreferences.set(id, preference === 'blocked' ? null : 'blocked')
        }
        testID="exercise-block"
      />
      {isOwn ? (
        <>
          <Button
            label="Editar"
            variant="secondary"
            onPress={() => router.push(`/custom-exercise/${id}`)}
            testID="exercise-edit"
          />
          {confirmingDelete ? (
            <View accessibilityRole="alert" className="gap-2" testID="exercise-delete-confirmation">
              <Text>
                Excluir este exercício? Ele sai do catálogo; os treinos que já o usam continuam com
                ele.
              </Text>
              <Button
                label="Excluir"
                variant="danger"
                onPress={remove}
                testID="exercise-delete-confirm"
              />
              <Button
                label="Cancelar"
                variant="ghost"
                onPress={() => setConfirmingDelete(false)}
                testID="exercise-delete-cancel"
              />
            </View>
          ) : (
            <Button
              label="Excluir"
              variant="ghost"
              onPress={() => setConfirmingDelete(true)}
              testID="exercise-delete"
            />
          )}
        </>
      ) : null}
      <Button label="Voltar" variant="ghost" onPress={close} />
    </Screen>
  );
}
