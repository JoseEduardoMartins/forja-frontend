import { CatalogScreen } from '@/features/catalog/CatalogScreen';
import { LocalDataGate } from '@/features/sync/LocalDataProvider';

export default function CatalogRoute() {
  return (
    <LocalDataGate>
      <CatalogScreen />
    </LocalDataGate>
  );
}
