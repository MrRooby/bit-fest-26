/** Typy odpowiedzi backendu dla Marketu (docs/backend/endpoints.md: listings, prices, votes, catalog). */
import type { TrustRank } from '@/ui/trust';

export type ListingType = 'give' | 'seek' | 'sell' | 'trade';

export type CatalogKind = 'component' | 'device';

export type Seller = { username: string; level: number };

export type Listing = {
  id: number;
  type: ListingType;
  title: string;
  description: string | null;
  component_id: number | null;
  device_id: number | null;
  price: number | null;
  latitude: number | null;
  longitude: number | null;
  is_active: boolean;
  trust_points: number;
  trust_rank: TrustRank;
  sold_price: number | null;
  sold_at: string | null;
  buyer_username: string | null;
  seller: Seller;
  created_at: string;
  updated_at: string;
};

export type PeriodMedian = { median_price: number | null; sales_count: number; computed_at: string };

export type Medians = {
  week: PeriodMedian | null;
  month: PeriodMedian | null;
  all: PeriodMedian | null;
};

export type ListingFault = {
  id: number;
  listing_id: number;
  component_id: number | null;
  description: string;
  created_at: string;
};

export type ListingImage = {
  id: number;
  mime_type: string;
  source_url: string | null;
  author: string | null;
  license: string | null;
  /** Ścieżka pliku z wersją (`/api/images/{id}?v=…`). */
  url: string;
};

export type ItemRef = { item_type: CatalogKind; id: number; name: string };

export type ListingDetail = Listing & {
  item: ItemRef | null;
  medians: Medians | null;
  faults: ListingFault[];
  images: ListingImage[];
};

export type PriceInfo = {
  item_type: CatalogKind;
  item_id: number;
  medians: Medians;
  supply: { inventory_users: number; listings: number };
  demand: { listings: number };
};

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

export type VoteResult = {
  item_type: 'component' | 'device' | 'listing';
  item_id: number;
  weight: number;
  voted: boolean;
  trust_points: number;
  trust_rank: TrustRank;
};

/** Rozmowa z `/api/messages` (do podpowiedzi kupującego). */
export type Conversation = {
  listing_id: number;
  listing_title: string;
  listing_is_active: boolean;
  with_username: string;
  last_message: string | null;
  unread: number;
};

/** Ciało POST/PATCH `/api/listings`. */
export type ListingPayload = {
  type: ListingType;
  title: string;
  description: string | null;
  component_id: number | null;
  device_id: number | null;
  price: number | null;
  latitude: number | null;
  longitude: number | null;
};
