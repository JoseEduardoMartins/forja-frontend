import { ScreeningFlowScreen } from '@/features/health/ScreeningFlowScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function ScreeningRoute() {
  return (
    <LocalDataGate>
      <ScreeningFlowScreen />
    </LocalDataGate>
  );
}
