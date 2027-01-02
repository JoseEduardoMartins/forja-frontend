import { NeedsLoginBanner } from '@/features/auth/NeedsLogin';
import { HealthGateCard } from '@/features/health/HealthGateCard';
import { SuggestionList } from '@/features/history/SuggestionCard';
import { useLocalData } from '@/features/sync/LocalDataProvider';
import { SyncStatusBadge } from '@/features/sync/SyncStatusBadge';
import { StartPlanCard } from '@/features/workouts/StartPlanCard';
import { Screen, Text } from '@/ui';

import { InProgressCard, SessionConflictCard } from './InProgressCards';
import { NextWorkoutCard } from './NextWorkoutCard';
import { OfflineNotice } from '@/features/sync/OfflineNotice';

export function TodayScreen() {
  const { repositories } = useLocalData();
  const active = repositories.plans.active();
  const sessions = repositories.sessions.inProgress();
  return (
    <Screen>
      <OfflineNotice />
      <Text variant="title">Hoje</Text>
      <SyncStatusBadge />
      <NeedsLoginBanner />
      <HealthGateCard />
      {sessions.length > 1 ? (
        <SessionConflictCard sessions={sessions} />
      ) : sessions[0] ? (
        <InProgressCard session={sessions[0]} />
      ) : active ? (
        <NextWorkoutCard active={active} />
      ) : (
        <StartPlanCard />
      )}
      {/* Só as que mudam algo no treino; "manter" fica no resumo (decisão 130). */}
      <SuggestionList
        suggestions={repositories.suggestions.pending()}
        title="Sugestões para o seu treino"
        testID="today-suggestions"
      />
    </Screen>
  );
}
