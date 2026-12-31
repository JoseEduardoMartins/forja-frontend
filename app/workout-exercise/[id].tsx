import { useLocalSearchParams } from 'expo-router';

import { LocalDataGate } from '@/features/sync/LocalDataProvider';
import { ExerciseEditScreen } from '@/features/workouts/ExerciseEditScreen';

export default function WorkoutExerciseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <ExerciseEditScreen key={id} id={id} />
    </LocalDataGate>
  );
}
