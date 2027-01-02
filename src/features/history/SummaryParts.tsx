import { View } from 'react-native';

import type { SessionSummary } from '@/domain/tracking/summary';
import { formatMetric, METRIC_LABELS } from '@/domain/tracking/metrics';
import { formatDuration } from '@/domain/tracking/format';
import { Text } from '@/ui';

const sets = (n: number) => (n === 1 ? '1 série' : `${n} séries`);

/** Duração, séries concluídas e exercícios pulados (EXE-19), no resumo e no detalhe do histórico. */
export function SummaryTotals({ summary, testID }: { summary: SessionSummary; testID: string }) {
  return (
    <View
      className="gap-1 rounded-xl border border-border bg-surface p-4"
      testID={`${testID}-totals`}
    >
      <Text
        testID={`${testID}-duration`}
      >{`Duração: ${formatDuration(summary.durationSeconds)}`}</Text>
      <Text testID={`${testID}-sets`}>
        {`Séries concluídas: ${summary.workingSets}${
          summary.warmupSets > 0 ? `, mais ${sets(summary.warmupSets)} de aquecimento` : ''
        }`}
      </Text>
      {summary.skippedExercises > 0 ? (
        <Text testID={`${testID}-skipped`}>
          {summary.skippedExercises === 1
            ? '1 exercício pulado'
            : `${summary.skippedExercises} exercícios pulados`}
        </Text>
      ) : null}
    </View>
  );
}

/** Os recordes da sessão, com o valor de antes (decisão 137). */
export function SummaryRecords({ summary, testID }: { summary: SessionSummary; testID: string }) {
  return (
    <View className="gap-2" testID={`${testID}-records`}>
      <Text variant="heading">Recordes</Text>
      {summary.records.length === 0 ? (
        <Text variant="muted" testID={`${testID}-no-records`}>
          Nenhum recorde desta vez.
        </Text>
      ) : (
        summary.records.map((r, i) => (
          <Text key={r.exerciseId} testID={`${testID}-record-${i}`}>
            {`${r.name}: ${METRIC_LABELS[r.kind].toLowerCase()}, ${formatMetric(r.kind, r.value)} (antes, ${formatMetric(r.kind, r.previous)})`}
          </Text>
        ))
      )}
    </View>
  );
}
