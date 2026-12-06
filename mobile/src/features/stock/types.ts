/** Typy odpowiedzi modułu zapasu (docs/backend/endpoints.md, backend/app/modules/inventory). */

export type ComponentRef = { id: number; part_number: string; name: string };

export type DeviceRef = { id: number; manufacturer: string; model: string };

export type Fault = {
  id: number;
  inventory_item_id: number | null;
  listing_id: number | null;
  component_id: number | null;
  description: string;
  created_at: string;
};

/** Pozycja zapasu: dokładnie jedno z `component` / `device`. */
export type InventoryItem = {
  id: number;
  component: ComponentRef | null;
  device: DeviceRef | null;
  quantity: number;
  is_public: boolean;
  faults: Fault[];
  created_at: string;
  updated_at: string;
};

export type InventoryItemCreate = {
  component_id?: number;
  device_id?: number;
  quantity: number;
  is_public: boolean;
};

export type InventoryItemPatch = { quantity?: number; is_public?: boolean };

export type FaultCreate = { description: string; component_id?: number | null };

/** `GET /api/inventory/buildable`. */
export type BuildableInstruction = {
  instruction_id: number;
  title: string;
  required_count: number;
  owned_count: number;
  percent: number;
};

export type Holder = { username: string; quantity: number; device: DeviceRef | null };

export type ListingType = 'give' | 'seek' | 'sell' | 'trade';

/** Ogłoszenie przy braku. Backend zwraca liczby dziesiętne jako napisy (np. `"54.347000"`). */
export type MissingListing = {
  id: number;
  type: ListingType | string;
  title: string;
  username: string;
  price: string | number | null;
  component_id: number | null;
  device: DeviceRef | null;
  latitude: string | number | null;
  longitude: string | number | null;
};

export type MissingComponent = {
  component_id: number;
  part_number: string;
  name: string;
  required: number;
  owned: number;
  missing: number;
  holders: Holder[];
  listings: MissingListing[];
};

/** `GET /api/instructions/{id}/missing`. */
export type MissingReport = {
  instruction_id: number;
  title: string;
  required_count: number;
  owned_count: number;
  missing: MissingComponent[];
};

/** Wpis katalogu w wyszukiwarce (`GET /api/components`, `GET /api/devices`). */
export type CatalogComponent = {
  id: number;
  part_number: string;
  name: string;
  manufacturer: string | null;
  category: string | null;
};

export type CatalogDevice = {
  id: number;
  manufacturer: string;
  model: string;
  category: string | null;
};

/** Szczegóły urządzenia: tylko pola potrzebne do wyboru komponentu usterki. */
export type DeviceDetail = CatalogDevice & {
  components: (CatalogComponent & { quantity: number })[];
};

export type ItemKind = 'component' | 'device';

export type InventoryFilters = {
  kind?: '' | ItemKind;
  group?: string;
  category?: string;
  q?: string;
};

/** Wybrany przedmiot w wybieraku. */
export type PickedItem = { kind: ItemKind; id: number; title: string; meta: string | null };
