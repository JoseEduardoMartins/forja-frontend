import { ProfileDataScreen } from '@/features/profile/ProfileDataScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function ProfileDataRoute() {
  return (
    <LocalDataGate>
      <ProfileDataScreen />
    </LocalDataGate>
  );
}
