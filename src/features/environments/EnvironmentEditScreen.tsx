import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  EMPTY_ENVIRONMENT_FORM,
  formFromEnvironment,
  toDomainEnvironment,
  toEnvironmentInput,
  type EnvironmentType,
} from '@/domain/environment/form';
import { describeChange } from '@/domain/workout/environment-change';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { proposeEnvironmentImpact } from '@/features/workouts/environment-change';
import { Button, EmptyState, Screen, Text } from '@/ui';

import { EnvironmentForm } from './EnvironmentForm';
import { useEnvironmentCatalog } from './useCatalog';
import { useEnvironmentForm } from './useEnvironmentForm';

type Impact = NonNullable<ReturnType<typeof proposeEnvironmentImpact>>;

const SAVE_ERROR = 'Não foi possível salvar. Confira a lista e tente de novo.';
const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

/**
 * Cadastrar ou editar um ambiente (`id` = 'new' para um novo). O primeiro ambiente da conta vira o
 * padrão. Excluir pede confirmação; treinos e histórico continuam (AMB-09).
 */
export function EnvironmentEditScreen({ id }: { id: string }) {
  const { repositories, now, userId } = useLocalData();
  const repo = repositories.environments;
  const isNew = id === 'new';
  const existing = isNew ? null : repo.get(id);
  const [initial] = useState(() =>
    existing
      ? formFromEnvironment({
          ...existing,
          type: existing.type as EnvironmentType,
          space: existing.space as 'small' | 'normal',
          equipment: repo.equipmentOf(existing.id),
        })
      : EMPTY_ENVIRONMENT_FORM,
  );
  const controller = useEnvironmentForm(() => initial);
  const { catalog, templates } = useEnvironmentCatalog();
  const nameOf = (exerciseId: string) =>
    repositories.catalog
      .domainCatalog({ ownerId: userId, includeInactive: true })
      .exercises.find((e) => e.id === exerciseId)?.name ?? 'Exercício';
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // A revisão vale para o formulário de quando foi aberta.
  const [review, setReview] = useState<{ impacted: Impact; form: unknown } | null>(null);

  if (!isNew && !existing) {
    return (
      <Screen>
        <EmptyState title="Ambiente não encontrado" description="Ele pode ter sido excluído." />
        <Button label="Voltar" variant="secondary" onPress={close} />
      </Screen>
    );
  }

  const persist = (impacted: Impact) => {
    try {
      const input = toEnvironmentInput(controller.latest.current);
      if (existing) {
        repo.save(existing.id, input);
        for (const { workout, changes } of impacted) {
          repositories.plans.changeWorkoutEnvironment(workout.id, existing.id, changes);
        }
      } else repo.create({ ...input, isDefault: repo.list().length === 0 });
      close();
    } catch {
      setReview(null);
      setError(SAVE_ERROR);
    }
  };

  // Com treinos neste ambiente, salvar mostra antes o que troca e o que sai (AMB-10, decisão 95).
  const save = () => {
    setError(null);
    const impacted = existing
      ? proposeEnvironmentImpact(
          repositories,
          userId,
          existing.id,
          toDomainEnvironment(controller.latest.current),
        )
      : [];
    if (impacted && impacted.length > 0) {
      setReview({ impacted, form: controller.latest.current });
    } else persist([]);
  };

  return (
    <Screen scroll>
      <Text variant="title">{isNew ? 'Novo ambiente' : 'Editar ambiente'}</Text>
      <EnvironmentForm catalog={catalog} templates={templates} controller={controller} now={now} />
      {error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-danger">
          {error}
        </Text>
      ) : null}
      <View className="gap-3 pt-2">
        {review ? (
          <View className="gap-2" accessibilityRole="alert" testID="environment-changes">
            <Text variant="heading">Isto muda nos seus treinos</Text>
            {review.impacted.map(({ workout, changes }) => (
              <View key={workout.id} className="gap-1" testID={`environment-changes-${workout.id}`}>
                <Text className="font-semibold">{workout.name}</Text>
                {changes
                  .filter((c) => c.kind !== 'kept')
                  .map((change, i) => (
                    <Text key={`${change.fromExerciseId}-${i}`}>
                      {describeChange(change, nameOf)}
                    </Text>
                  ))}
              </View>
            ))}
            <Button
              label="Salvar e aplicar trocas"
              onPress={() =>
                // Mudou a lista depois de abrir a revisão: revisa de novo.
                controller.latest.current === review.form ? persist(review.impacted) : save()
              }
              testID="environment-changes-apply"
            />
            <Button
              label="Voltar à lista"
              variant="secondary"
              onPress={() => setReview(null)}
              testID="environment-changes-cancel"
            />
          </View>
        ) : (
          <Button
            label="Salvar ambiente"
            onPress={save}
            disabled={!controller.canSave}
            testID="environment-save"
          />
        )}
        {existing && !existing.isDefault ? (
          <Button
            label="Usar como padrão"
            variant="secondary"
            onPress={() => {
              repo.setDefault(existing.id);
              close();
            }}
            testID="environment-set-default"
          />
        ) : null}
        {existing && !confirmingDelete ? (
          <Button
            label="Excluir ambiente"
            variant="danger"
            onPress={() => setConfirmingDelete(true)}
            testID="environment-delete"
          />
        ) : null}
        {existing && confirmingDelete ? (
          <View className="gap-3" accessibilityRole="alert" testID="environment-delete-confirm">
            <Text>
              {`Excluir ${existing.name}? Os treinos e o histórico continuam, e os treinos que usavam este lugar vão pedir outro ambiente.`}
            </Text>
            <Button
              label="Excluir"
              variant="danger"
              onPress={() => {
                repo.remove(existing.id);
                close();
              }}
              testID="environment-delete-yes"
            />
            <Button
              label="Cancelar"
              variant="secondary"
              onPress={() => setConfirmingDelete(false)}
              testID="environment-delete-no"
            />
          </View>
        ) : null}
        <Button label="Cancelar" variant="ghost" onPress={close} testID="environment-cancel" />
      </View>
    </Screen>
  );
}
