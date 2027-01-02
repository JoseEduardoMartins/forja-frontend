import { DeleteAccountScreen } from '@/features/profile/DeleteAccountScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function DeleteAccountRoute() {
  return (
    <LocalDataGate>
      <DeleteAccountScreen />
    </LocalDataGate>
  );
}
