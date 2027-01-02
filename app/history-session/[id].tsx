import { useLocalSearchParams } from 'expo-router';

import { HistorySessionScreen } from '@/features/history/HistorySessionScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function HistorySessionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <HistorySessionScreen key={id} sessionId={id} />
    </LocalDataGate>
  );
}
