import { router } from 'expo-router';
import { View } from 'react-native';

import { formatMetric, METRIC_LABELS } from '@/domain/tracking/metrics';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text } from '@/ui';

import { bestValue, pointDate } from './chart';
import { ExerciseChart } from './ExerciseChart';

const back = () => (router.canGoBack() ? router.back() : router.replace('/history'));

/**
 * A evolução de um exercício (decisões 138 e 149): a métrica certa para os controles, o melhor
 * valor, o gráfico e a mesma informação em lista de texto, da sessão mais recente para a mais
 * antiga.
 */
export function ExerciseHistoryScreen({ exerciseId }: { exerciseId: string }) {
  const { repositories, userId } = useLocalData();
  const name = repositories.catalog
    .domainCatalog({ ownerId: userId, includeInactive: true })
    .exercises.find((e) => e.id === exerciseId)?.name;
  const series = repositories.history.series(exerciseId);
  const points = series?.points ?? [];
  const best = series ? bestValue(series.kind, points) : null;
  return (
    <Screen scroll>
      <Text variant="title" testID="evolution-name">
        {name ?? 'Exercício'}
      </Text>
      {!series || best === null ? (
        <EmptyState
          title="Ainda sem evolução"
          description="Conclua um treino com este exercício para ver a evolução aqui."
        />
      ) : (
        <>
          <Text variant="heading" testID="evolution-metric">
            {series.kind === 'assistance'
              ? `${METRIC_LABELS[series.kind]} (quanto menor, melhor)`
              : METRIC_LABELS[series.kind]}
          </Text>
          <Text testID="evolution-best">{`Melhor: ${formatMetric(series.kind, best)}`}</Text>
          <ExerciseChart kind={series.kind} points={points} />
          <View className="gap-1" testID="evolution-list">
            <Text variant="heading">Sessões</Text>
            {[...points].reverse().map((p, i) => (
              <Text key={p.sessionId} testID={`evolution-point-${i}`}>
                {`${pointDate(p)}: ${formatMetric(series.kind, p.value)}`}
              </Text>
            ))}
          </View>
        </>
      )}
      <Button label="Voltar" variant="secondary" onPress={back} testID="evolution-back" />
    </Screen>
  );
}
