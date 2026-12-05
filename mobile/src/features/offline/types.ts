/** Paczki do pracy lokalnej z `/api/sync/*` (backend/app/modules/sync/schemas.py). */
import type { TrustRank } from '@/ui/trust';

/** Każdy wiersz paczki; `deleted_at` ustawione = usunąć u siebie. */
type SyncRow = { updated_at: string; deleted_at: string | null };

type Trusted = { trust_points: number; trust_rank: TrustRank };

export type SyncComponent = SyncRow &
  Trusted & {
    id: number;
    part_number: string;
    name: string;
    manufacturer: string | null;
    category: string | null;
    description: string | null;
    manufacturer_doc_url: string | null;
    alldatasheet_url: string | null;
    created_by: number;
    created_at: string;
  };

export type SyncDevice = SyncRow &
  Trusted & {
    id: number;
    manufacturer: string;
    model: string;
    category: string | null;
    description: string | null;
    manufacturer_doc_url: string | null;
    created_by: number;
    created_at: string;
  };

export type SyncTradeName = SyncRow & { id: number; device_id: number; trade_name: string };

export type SyncEan = SyncRow & { id: number; device_id: number; ean: string };

export type SyncDeviceComponent = SyncRow & { device_id: number; component_id: number; quantity: number };

export type SyncImage = SyncRow & {
  id: number;
  item_type: 'component' | 'device';
  item_id: number;
  mime_type: string;
  /** `null` dla usuniętych. */
  data_base64: string | null;
  source_url: string | null;
  author: string | null;
  license: string | null;
  created_at: string;
};

export type SyncInstruction = SyncRow & {
  id: number;
  title: string;
  content: string;
  author_id: number;
  created_at: string;
};

export type SyncInstructionComponent = SyncRow & { instruction_id: number; component_id: number; quantity: number };

type SyncBase = {
  since: string | null;
  /** Znacznik do następnego wywołania (`?since=<cursor>`). */
  cursor: string;
};

export type CatalogSync = SyncBase & {
  components: SyncComponent[];
  devices: SyncDevice[];
  device_trade_names: SyncTradeName[];
  device_eans: SyncEan[];
  device_components: SyncDeviceComponent[];
  /** `null`, gdy zdjęcia nie były zamówione. */
  images: SyncImage[] | null;
};

export type InstructionsSync = SyncBase & {
  instructions: SyncInstruction[];
  instruction_components: SyncInstructionComponent[];
};

export type PackageName = 'catalog' | 'instructions';

/** Stan pobranej paczki w telefonie. */
export type PackageState = {
  name: PackageName;
  /** Serwer, z którego pochodzi paczka. */
  serverUrl: string;
  cursor: string;
  /** Czas ostatniej synchronizacji (ms od epoki, czas telefonu). */
  syncedAt: number;
  withImages: boolean;
  /** Liczba wierszy w tabelach paczki, np. `{ components: 217 }`. */
  counts: Record<string, number>;
  /** Przybliżony rozmiar danych w bajtach. */
  bytes: number;
};

/** Zdjęcie z paczki, gotowe do wyświetlenia (`data:` URI). */
export type LocalImage = {
  id: number;
  uri: string;
  mime_type: string;
  author: string | null;
  license: string | null;
  source_url: string | null;
};
