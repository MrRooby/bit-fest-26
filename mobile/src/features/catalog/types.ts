/** Typy odpowiedzi modułów catalog, instructions, prices, listings i votes (schematy w backend/app/modules). */
import type { TrustRank } from '@/ui/trust';

export type CatalogType = 'component' | 'device' | 'instruction';

export type CategoryGroup = {
  name: string;
  categories: string[];
};

export type CatalogCategories = {
  devices: CategoryGroup[];
  components: CategoryGroup[];
};

type Trusted = { trust_points: number; trust_rank: TrustRank };

export type DocLink = { source: 'manufacturer' | 'alldatasheet'; url: string };

export type ComponentOut = Trusted & {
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
  updated_at: string;
  median_price?: number | string | null;
  has_free_listing?: boolean;
  active_listing_type?: ListingType | null;
};

export type ComponentDevice = Trusted & {
  id: number;
  manufacturer: string;
  model: string;
  category: string | null;
  quantity: number;
};

export type ComponentDetail = ComponentOut & {
  docs: DocLink[];
  devices: ComponentDevice[];
};

export type DeviceOut = Trusted & {
  id: number;
  manufacturer: string;
  model: string;
  category: string | null;
  description: string | null;
  manufacturer_doc_url: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  median_price?: number | string | null;
  has_free_listing?: boolean;
  active_listing_type?: ListingType | null;
};

export type DeviceComponent = Trusted & {
  id: number;
  part_number: string;
  name: string;
  manufacturer: string | null;
  category: string | null;
  quantity: number;
};

export type DeviceDetail = DeviceOut & {
  docs: DocLink[];
  trade_names: { id: number; trade_name: string }[];
  eans: { id: number; ean: string }[];
  components: DeviceComponent[];
};

export type AuthorRef = { id: number; username: string };

export type InstructionSummary = {
  id: number;
  title: string;
  author: AuthorRef;
  component_count: number;
  created_at: string;
  updated_at: string;
};

export type RequiredComponent = {
  component_id: number;
  part_number: string;
  name: string;
  quantity: number;
};

export type ImageRef = {
  id: number;
  mime_type: string;
  author: string | null;
  license: string | null;
  source_url: string | null;
};

export type InstructionOut = {
  id: number;
  title: string;
  content: string;
  author: AuthorRef;
  components: RequiredComponent[];
  images: ImageRef[];
  created_at: string;
  updated_at: string;
};

export type DeviceRef = { id: number; manufacturer: string; model: string };

export type MissingComponent = {
  component_id: number;
  part_number: string;
  name: string;
  required: number;
  owned: number;
  missing: number;
  holders: { username: string; quantity: number; device: DeviceRef | null }[];
  listings: {
    id: number;
    type: ListingType;
    title: string;
    username: string;
    price: number | string | null;
    component_id: number | null;
    device: DeviceRef | null;
  }[];
};

export type MissingOut = {
  instruction_id: number;
  title: string;
  required_count: number;
  owned_count: number;
  missing: MissingComponent[];
};

export type PeriodMedian = { median_price: number | null; sales_count: number; computed_at: string };

export type PriceInfo = {
  item_type: 'component' | 'device';
  item_id: number;
  medians: { week: PeriodMedian | null; month: PeriodMedian | null; all: PeriodMedian | null };
  supply: { inventory_users: number; listings: number };
  demand: { listings: number };
};

export type ListingType = 'give' | 'seek' | 'sell' | 'trade';

/** Pola ogłoszenia potrzebne w sekcji „Kto ma”. */
export type ListingOut = Trusted & {
  id: number;
  type: ListingType;
  title: string;
  description: string | null;
  component_id: number | null;
  device_id: number | null;
  price: number | null;
  is_active: boolean;
  seller: { username: string; level: number };
  created_at: string;
};

export type VoteResult = {
  item_type: 'component' | 'device' | 'listing';
  item_id: number;
  weight: number;
  voted: boolean;
  trust_points: number;
  trust_rank: TrustRank;
};

/** Ciała zapisu. */
export type ComponentInput = {
  part_number: string;
  name: string;
  manufacturer: string | null;
  category: string | null;
  description: string | null;
  manufacturer_doc_url: string | null;
  alldatasheet_url: string | null;
};

export type DeviceInput = {
  manufacturer: string;
  model: string;
  category: string | null;
  description: string | null;
  manufacturer_doc_url: string | null;
};

export type RequiredComponentInput = { component_id: number; quantity: number };

export type InstructionInput = {
  title: string;
  content: string;
  components: RequiredComponentInput[];
};
