import { useLocalSearchParams } from 'expo-router';

import { SessionSummaryScreen } from '@/features/history/SessionSummaryScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function SessionSummaryRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <SessionSummaryScreen key={id} sessionId={id} />
    </LocalDataGate>
  );
}
