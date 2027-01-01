import { useLocalSearchParams } from 'expo-router';

import { ElsewhereScreen } from '@/features/session/ElsewhereScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function ElsewhereRoute() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>();
  return (
    <LocalDataGate>
      <ElsewhereScreen key={workoutId} workoutId={workoutId} />
    </LocalDataGate>
  );
}
