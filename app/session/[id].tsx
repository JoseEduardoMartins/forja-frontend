import { useLocalSearchParams } from 'expo-router';

import { SessionScreen } from '@/features/session/SessionScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function SessionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <SessionScreen key={id} sessionId={id} />
    </LocalDataGate>
  );
}
