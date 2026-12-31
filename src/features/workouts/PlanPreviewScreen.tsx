import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { generateWorkoutPlan } from '@/domain/generator/generate';
import type { GeneratedPlan } from '@/domain/generator/types';
import type { GateReason } from '@/domain/profile/screening';
import { useLocalData, type LocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, ErrorState, Screen, Text } from '@/ui';

import { createManualPlan, environmentNames } from './actions';
import { CoverageCard } from './CoverageCard';
import { DayCard } from './DayCard';

type Attempt =
  | { kind: 'ready'; plan: GeneratedPlan }
  | { kind: 'missing'; reason: 'profile_incomplete' | 'no_environment' }
  | { kind: 'blocked'; reason: GateReason; message: string }
  | { kind: 'error' };

/** Gera um plano com uma semente nova (GER-27), sem gravar nada. */
function attempt(
  repositories: LocalData['repositories'],
  catalog: ReturnType<LocalData['repositories']['catalog']['domainCatalog']>,
): Attempt {
  try {
    const input = repositories.generation.input();
    if (!input.ok) return { kind: 'missing', reason: input.reason };
    const result = generateWorkoutPlan(input.input, catalog, repositories.generation.newSeed());
    if (!result.ok) return { kind: 'blocked', reason: result.reason, message: result.message };
    return { kind: 'ready', plan: result.plan };
  } catch {
    return { kind: 'error' };
  }
}

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const toWorkout = () => router.replace('/workout');

/**
 * A prévia do plano (decisões 85 e 86): os dias com o tempo estimado, a cobertura com os motivos e
 * os avisos. Nada é gravado até "Usar este plano"; "Gerar outro" sorteia de novo.
 */
export function PlanPreviewScreen() {
  const { repositories } = useLocalData();
  const catalog = useMemo(() => repositories.catalog.domainCatalog(), [repositories]);
  const [current, setCurrent] = useState(() => attempt(repositories, catalog));
  const saving = useRef(false);

  if (current.kind === 'error') {
    return (
      <Screen>
        <ErrorState
          title="Não deu para gerar o treino"
          description="Tente de novo. Seus dados continuam guardados."
          onRetry={() => setCurrent(attempt(repositories, catalog))}
        />
      </Screen>
    );
  }

  if (current.kind === 'missing') {
    const noEnvironment = current.reason === 'no_environment';
    return (
      <Screen>
        <EmptyState
          title={noEnvironment ? 'Cadastre onde você treina' : 'Faltam dados do questionário'}
          description={
            noEnvironment
              ? 'O treino usa só o que existe no ambiente. Cadastre um para gerar.'
              : 'Confira idade, nível e preferências no Perfil antes de gerar.'
          }
        />
        <Button
          label={noEnvironment ? 'Cadastrar ambiente' : 'Ir para o Perfil'}
          onPress={() => router.replace(noEnvironment ? '/environment/new' : '/profile')}
        />
        <Button label="Cancelar" variant="secondary" onPress={close} />
      </Screen>
    );
  }

  if (current.kind === 'blocked') {
    return (
      <Screen>
        <EmptyState title="A geração está bloqueada" description={current.message} />
        <Button
          label="Montar meu treino"
          testID="plan-manual"
          onPress={() => {
            createManualPlan(repositories);
            toWorkout();
          }}
        />
        <Button label="Cancelar" variant="secondary" onPress={close} />
      </Screen>
    );
  }

  const { plan } = current;
  const names = environmentNames(repositories);
  const exerciseName = (id: string) => catalog.exercises.find((e) => e.id === id)?.name ?? '';
  const accept = () => {
    if (saving.current) return;
    saving.current = true;
    repositories.plans.saveGenerated(plan);
    toWorkout();
  };

  return (
    <Screen scroll>
      <Text variant="title">Prévia do treino</Text>
      <Text variant="muted">
        {repositories.plans.active()
          ? 'Seu plano atual só muda se você usar este.'
          : 'Confira antes de usar. Depois você pode editar tudo.'}
      </Text>
      {plan.warnings.length > 0 ? (
        <View
          className="gap-2 rounded-xl border-2 border-warning bg-surface p-4"
          testID="plan-warnings"
          accessibilityLiveRegion="polite"
        >
          <Text variant="heading">Avisos</Text>
          {plan.warnings.map((w, i) => (
            <Text key={`${w.code}-${i}`}>{w.message}</Text>
          ))}
        </View>
      ) : null}
      {plan.days.map((day, i) => (
        <DayCard
          key={i}
          testID={`preview-day-${i}`}
          name={day.name}
          environmentName={day.environmentId ? (names.get(day.environmentId) ?? null) : null}
          estimatedSeconds={day.estimatedSeconds}
          exercises={day.exercises.map((e, j) => ({
            key: `${j}-${e.exerciseId}`,
            name: exerciseName(e.exerciseId),
            prescription: e.prescription,
            hint: e.loadHint,
          }))}
        />
      ))}
      <CoverageCard coverage={plan.coverage} catalog={catalog} />
      <Button label="Usar este plano" testID="plan-accept" onPress={accept} />
      <Button
        label="Gerar outro"
        variant="secondary"
        testID="plan-regenerate"
        onPress={() => setCurrent(attempt(repositories, catalog))}
      />
      <Button label="Cancelar" variant="ghost" onPress={close} />
    </Screen>
  );
}
