import { useLocalSearchParams } from 'expo-router';

import { ExerciseHistoryScreen } from '@/features/history/ExerciseHistoryScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function ExerciseHistoryRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <ExerciseHistoryScreen key={id} exerciseId={id} />
    </LocalDataGate>
  );
}
