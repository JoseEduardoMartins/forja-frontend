import { PlanPreviewScreen } from '@/features/workouts/PlanPreviewScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function PlanPreviewRoute() {
  return (
    <LocalDataGate>
      <PlanPreviewScreen />
    </LocalDataGate>
  );
}
