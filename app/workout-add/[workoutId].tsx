import { useLocalSearchParams } from 'expo-router';

import { LocalDataGate } from '@/features/sync/LocalDataProvider';
import { AddExerciseScreen } from '@/features/workouts/AddExerciseScreen';

export default function WorkoutAddRoute() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>();
  return (
    <LocalDataGate>
      <AddExerciseScreen key={workoutId} workoutId={workoutId} />
    </LocalDataGate>
  );
}
