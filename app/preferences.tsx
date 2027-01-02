import { PreferencesScreen } from '@/features/profile/PreferencesScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function PreferencesRoute() {
  return (
    <LocalDataGate>
      <PreferencesScreen />
    </LocalDataGate>
  );
}
