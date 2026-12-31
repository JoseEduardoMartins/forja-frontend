import { useLocalSearchParams } from 'expo-router';

import { EnvironmentEditScreen } from '@/features/environments/EnvironmentEditScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function EnvironmentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LocalDataGate>
      <EnvironmentEditScreen key={id} id={id} />
    </LocalDataGate>
  );
}
