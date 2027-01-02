import { router } from 'expo-router';

import { useLocalData } from '@/features/sync/LocalDataProvider';
import { Button, ErrorState, Screen, Text } from '@/ui';

import { SuggestionList } from './SuggestionCard';
import { SummaryRecords, SummaryTotals } from './SummaryParts';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

const toToday = () => router.replace('/');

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
        <OfflineNotice />
        <ErrorState title="Resumo indisponível" description="Este treino não foi concluído." />
        <Button label="Fechar" onPress={toToday} testID="summary-close" />
      </Screen>
    );
  }
  const { session, summary } = detail;
  const suggestions = repositories.suggestions.forSession(sessionId);
  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">Treino concluído</Text>
      <Text variant="heading" testID="summary-workout">
        {session.workoutNameSnapshot}
      </Text>
      <SummaryTotals summary={summary} testID="summary" />
      <SummaryRecords summary={summary} testID="summary" />
      <SuggestionList
        suggestions={suggestions}
        title="Para o próximo treino"
        testID="summary-suggestions"
      />
      <Button label="Fechar" onPress={toToday} testID="summary-close" />
    </Screen>
  );
}
