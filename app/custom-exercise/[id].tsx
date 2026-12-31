import { useLocalSearchParams } from 'expo-router';

import { CustomExerciseScreen } from '@/features/catalog/CustomExerciseScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function CustomExerciseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <CustomExerciseScreen key={id} id={id} />
    </LocalDataGate>
  );
}
