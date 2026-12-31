import { useMemo } from 'react';
import { View } from 'react-native';

import { environmentSummary } from '@/domain/environment/summary';
import type { Catalog, Environment } from '@/domain/types';
import { Text } from '@/ui';

/**
 * O que o ambiente permite, recalculado a cada item marcado (continuação, 3.1; AMB-14): quantos
 * exercícios, músculos bem atendidos, limitados e sem opção, e até 3 itens que ampliariam as
 * opções, sem links nem propaganda.
 */
export function EnvironmentSummaryCard({
  catalog,
  environment,
}: {
  catalog: Catalog;
  environment: Environment;
}) {
  const summary = useMemo(() => environmentSummary(catalog, environment), [catalog, environment]);
  const names = (slugs: readonly string[]) =>
    slugs.map((slug) => catalog.muscleGroups.find((m) => m.slug === slug)?.name ?? slug).join(', ');
  const suggestions = summary.suggestedEquipmentIds
    .map((id) => catalog.equipment.find((e) => e.id === id)?.name)
    .filter(Boolean)
    .join(', ');
  return (
    <View
      className="gap-2 rounded-xl border border-border bg-surface-muted p-4"
      accessibilityLiveRegion="polite"
      testID="environment-summary"
    >
      <Text variant="heading">
        {summary.availableCount === 1
          ? '1 exercício disponível'
          : `${summary.availableCount} exercícios disponíveis`}
      </Text>
      {summary.good.length > 0 ? (
        <Text testID="summary-good">{`Bem atendidos: ${names(summary.good)}.`}</Text>
      ) : null}
      {summary.limited.length > 0 ? (
        <Text testID="summary-limited">{`Com poucas opções: ${names(summary.limited)}.`}</Text>
      ) : null}
      {summary.none.length > 0 ? (
        <Text testID="summary-none">{`Sem opção: ${names(summary.none)}.`}</Text>
      ) : null}
      {suggestions ? (
        <Text variant="caption" testID="summary-suggestions">
          {`Mais opções com: ${suggestions}.`}
        </Text>
      ) : null}
    </View>
  );
}
