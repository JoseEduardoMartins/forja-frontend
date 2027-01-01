import { router } from 'expo-router';
import { View } from 'react-native';

import { formatMetric, METRIC_LABELS } from '@/domain/tracking/metrics';
import { formatDuration } from '@/domain/tracking/format';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, ErrorState, Screen, Text } from '@/ui';

import { SuggestionList } from './SuggestionCard';

const toToday = () => router.replace('/');

const sets = (n: number) => (n === 1 ? '1 série' : `${n} séries`);

/**
 * O resumo ao concluir (EXE-19, decisão 136): duração, séries concluídas, recordes e as sugestões
 * para o próximo treino, inclusive "manter" (decisão 130). "Fechar" volta para Hoje.
 */
export function SessionSummaryScreen({ sessionId }: { sessionId: string }) {
  const { repositories } = useLocalData();
  const detail = repositories.history.detail(sessionId);
  if (!detail?.summary) {
    return (
      <Screen>
        <ErrorState title="Resumo indisponível" description="Este treino não foi concluído." />
        <Button label="Fechar" onPress={toToday} testID="summary-close" />
      </Screen>
    );
  }
  const { session, summary } = detail;
  const suggestions = repositories.suggestions.forSession(sessionId);
  return (
    <Screen scroll>
      <Text variant="title">Treino concluído</Text>
      <Text variant="heading" testID="summary-workout">
        {session.workoutNameSnapshot}
      </Text>
      <View
        className="gap-1 rounded-xl border border-border bg-surface p-4"
        testID="summary-totals"
      >
        <Text testID="summary-duration">{`Duração: ${formatDuration(summary.durationSeconds)}`}</Text>
        <Text testID="summary-sets">
          {`Séries concluídas: ${summary.workingSets}${
            summary.warmupSets > 0 ? `, mais ${sets(summary.warmupSets)} de aquecimento` : ''
          }`}
        </Text>
        {summary.skippedExercises > 0 ? (
          <Text testID="summary-skipped">
            {summary.skippedExercises === 1
              ? '1 exercício pulado'
              : `${summary.skippedExercises} exercícios pulados`}
          </Text>
        ) : null}
      </View>
      <View className="gap-2" testID="summary-records">
        <Text variant="heading">Recordes</Text>
        {summary.records.length === 0 ? (
          <Text variant="muted" testID="summary-no-records">
            Nenhum recorde desta vez.
          </Text>
        ) : (
          summary.records.map((r, i) => (
            <Text key={r.exerciseId} testID={`summary-record-${i}`}>
              {`${r.name}: ${METRIC_LABELS[r.kind].toLowerCase()}, ${formatMetric(r.kind, r.value)} (antes, ${formatMetric(r.kind, r.previous)})`}
            </Text>
          ))
        )}
      </View>
      <SuggestionList
        suggestions={suggestions}
        title="Para o próximo treino"
        testID="summary-suggestions"
      />
      <Button label="Fechar" onPress={toToday} testID="summary-close" />
    </Screen>
  );
}
