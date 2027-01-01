import { useLocalSearchParams } from 'expo-router';

import { SessionExerciseEditScreen } from '@/features/session/SessionExerciseEditScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function SessionExerciseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <SessionExerciseEditScreen key={id} id={id} />
    </LocalDataGate>
  );
}
