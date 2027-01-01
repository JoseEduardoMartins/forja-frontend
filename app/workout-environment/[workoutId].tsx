import { useLocalSearchParams } from 'expo-router';

import { LocalDataGate } from '@/features/sync/LocalDataProvider';
import { WorkoutEnvironmentScreen } from '@/features/workouts/WorkoutEnvironmentScreen';

export default function WorkoutEnvironmentRoute() {
  const { workoutId } = useLocalSearchParams<{ workoutId: string }>();
  return (
    <LocalDataGate>
      <WorkoutEnvironmentScreen key={workoutId} workoutId={workoutId} />
    </LocalDataGate>
  );
}
