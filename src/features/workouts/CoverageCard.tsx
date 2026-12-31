import { View } from 'react-native';

import type { MuscleCoverage } from '@/domain/generator/coverage';
import type { Catalog } from '@/domain/types';
import { Text } from '@/ui';

const STATUS_TEXT = { limited: 'Poucas opções', none: 'Sem opção' } as const;

/**
 * A cobertura da semana na prévia (continuação, 4.1; COB-05): os grupos bem atendidos e, para cada
 * grupo limitado ou sem opção, o motivo e o que ampliaria as opções. A situação vem em texto, não
 * só em cor.
 */
export function CoverageCard({
  coverage,
  catalog,
}: {
  coverage: readonly MuscleCoverage[];
  catalog: Catalog;
}) {
  const name = (slug: string) => catalog.muscleGroups.find((m) => m.slug === slug)?.name ?? slug;
  const good = coverage.filter((c) => c.status === 'good').map((c) => name(c.muscle));
  const weak = coverage.filter((c) => c.status !== 'good');
  return (
    <View
      className="gap-3 rounded-xl border border-border bg-surface-muted p-4"
      testID="plan-coverage"
    >
      <Text variant="heading">Músculos da semana</Text>
      {good.length > 0 ? (
        <Text testID="coverage-good">{`Bem atendidos: ${good.join(', ')}.`}</Text>
      ) : null}
      {weak.map((c) => {
        const suggestions = c.suggestedEquipmentIds
          .map((id) => catalog.equipment.find((e) => e.id === id)?.name)
          .filter(Boolean)
          .join(', ');
        return (
          <View key={c.muscle} className="gap-0.5" testID={`coverage-${c.muscle}`}>
            <Text>{`${name(c.muscle)}: ${STATUS_TEXT[c.status as 'limited' | 'none']}`}</Text>
            {c.reason ? <Text variant="caption">{c.reason}</Text> : null}
            {suggestions ? (
              <Text variant="caption">{`Mais opções com: ${suggestions}.`}</Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
