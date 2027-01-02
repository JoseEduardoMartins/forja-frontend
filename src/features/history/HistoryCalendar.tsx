import { View } from 'react-native';

import { dayLabel, monthGrid, monthLabel, type Month } from '@/domain/time/calendar';
import { Button, cn, Text } from '@/ui';

const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

const daysText = (n: number) => (n === 1 ? '1 dia' : `${n} dias`);

/**
 * O calendário do mês (decisões 139 e 147): marca os dias com treino concluído com um círculo
 * cheio e um ponto embaixo do número, então a marca não depende só da cor. O leitor de tela lê o dia
 * e se houve treino. Não passa do mês de hoje.
 */
export function HistoryCalendar({
  month,
  trainedDays,
  canGoNext,
  onPrevious,
  onNext,
}: {
  month: Month;
  trainedDays: readonly string[];
  canGoNext: boolean;
  onPrevious(): void;
  onNext(): void;
}) {
  const trained = new Set(trainedDays);
  const label = monthLabel(month);
  return (
    <View className="gap-2 rounded-xl border border-border bg-surface p-3" testID="calendar">
      <View className="flex-row items-center justify-between gap-2">
        <Button
          label="‹"
          variant="ghost"
          accessibilityLabel="Mês anterior"
          onPress={onPrevious}
          testID="calendar-previous"
        />
        <Text variant="heading" className="capitalize" testID="calendar-title">
          {label}
        </Text>
        <Button
          label="›"
          variant="ghost"
          accessibilityLabel="Próximo mês"
          disabled={!canGoNext}
          onPress={onNext}
          testID="calendar-next"
        />
      </View>
      <Text variant="caption" accessibilityLiveRegion="polite" testID="calendar-count">
        {trained.size === 0
          ? `Nenhum treino concluído em ${label}.`
          : `${daysText(trained.size)} com treino em ${label}.`}
      </Text>
      <View className="flex-row" importantForAccessibility="no-hide-descendants">
        {WEEKDAY_INITIALS.map((d, i) => (
          <Text
            key={i}
            variant="caption"
            className="flex-1 text-center"
            accessibilityElementsHidden
          >
            {d}
          </Text>
        ))}
      </View>
      {monthGrid(month).map((week, w) => (
        <View key={w} className="flex-row">
          {week.map((date, i) =>
            date === null ? (
              <View key={i} className="flex-1" />
            ) : (
              <View
                key={date}
                accessible
                accessibilityLabel={
                  trained.has(date) ? `${dayLabel(date)}, treino concluído` : dayLabel(date)
                }
                className="flex-1 items-center py-1"
                testID={`calendar-day-${date}`}
              >
                <View
                  className={cn(
                    'min-h-8 min-w-8 items-center justify-center rounded-full px-1',
                    trained.has(date) && 'bg-primary',
                  )}
                >
                  <Text className={cn(trained.has(date) && 'font-bold text-primary-foreground')}>
                    {String(Number(date.slice(8)))}
                  </Text>
                </View>
                <Text variant="caption">{trained.has(date) ? '•' : ' '}</Text>
              </View>
            ),
          )}
        </View>
      ))}
    </View>
  );
}
