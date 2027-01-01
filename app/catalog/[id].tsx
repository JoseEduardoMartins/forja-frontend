import { useLocalSearchParams } from 'expo-router';

import { CatalogExerciseScreen } from '@/features/catalog/CatalogExerciseScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function CatalogExerciseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <CatalogExerciseScreen key={id} id={id} />
    </LocalDataGate>
  );
}
