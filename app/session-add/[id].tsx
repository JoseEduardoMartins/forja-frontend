import { useLocalSearchParams } from 'expo-router';

import { SessionAddScreen } from '@/features/session/SessionAddScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function SessionAddRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <SessionAddScreen key={id} sessionId={id} />
    </LocalDataGate>
  );
}
