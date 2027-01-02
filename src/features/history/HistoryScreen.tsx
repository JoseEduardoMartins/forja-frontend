import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { HistoryCursor, HistoryEntry } from '@/data/repositories/history';
import { monthOf, shiftMonth } from '@/domain/time/calendar';
import { formatDate, localDate } from '@/domain/time/dates';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, EmptyState, Screen, Text } from '@/ui';

import { HistoryCalendar } from './HistoryCalendar';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

function EntryRow({ entry }: { entry: HistoryEntry }) {
  const date = formatDate(localDate(entry.startedAt));
  const abandoned = entry.status === 'abandoned';
  const details = [
    entry.environmentName,
    count(entry.exercises, 'exercício', 'exercícios'),
    count(entry.workingSets, 'série', 'séries'),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${entry.workoutName}, ${date}${abandoned ? ', descartado' : ''}. ${details}`}
      accessibilityHint="Abre o detalhe do treino"
      onPress={() => router.push(`/history-session/${entry.id}`)}
      className="min-h-12 gap-1 rounded-xl border border-border bg-surface p-4"
      testID={`history-entry-${entry.id}`}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="heading" className="flex-1">
          {entry.workoutName}
        </Text>
        <Text variant="caption">{date}</Text>
      </View>
      {abandoned ? (
        <Text variant="caption" testID={`history-entry-${entry.id}-abandoned`}>
          Descartado
        </Text>
      ) : null}
      <Text variant="muted">{details}</Text>
    </Pressable>
  );
}

/**
 * O histórico (decisões 139 e 148): o calendário do mês e a lista das sessões, da mais recente para
 * a mais antiga, 20 por vez. "Carregar mais" traz as 20 seguintes sem reler as anteriores do zero.
 */
export function HistoryScreen() {
  const { repositories, today } = useLocalData();
  const current = monthOf(today());
  const [month, setMonth] = useState(current);
  // Onde cada página começa; a primeira, do início. Cada página é lida de novo a cada mudança.
  const [cursors, setCursors] = useState<(HistoryCursor | null)[]>([null]);
  const pages = cursors.map((c) => repositories.history.page(c));
  const entries = pages.flatMap((p) => p.entries);
  const next = pages.at(-1)?.next ?? null;
  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">Histórico</Text>
      <HistoryCalendar
        month={month}
        trainedDays={repositories.history.trainedDays(month)}
        canGoNext={month < current}
        onPrevious={() => setMonth((m) => shiftMonth(m, -1))}
        onNext={() => setMonth((m) => shiftMonth(m, 1))}
      />
      {entries.length === 0 ? (
        <EmptyState
          title="Nenhuma sessão registrada"
          description="Seus treinos concluídos e sua evolução aparecem aqui."
        />
      ) : (
        <View className="gap-3" testID="history-list">
          <Text variant="heading">Sessões</Text>
          {entries.map((e) => (
            <EntryRow key={e.id} entry={e} />
          ))}
          {next ? (
            <Button
              label="Carregar mais"
              variant="secondary"
              onPress={() => setCursors((c) => (c.includes(next) ? c : [...c, next]))}
              testID="history-more"
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}
