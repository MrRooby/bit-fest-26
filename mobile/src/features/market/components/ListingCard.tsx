/**
 * Karta ogłoszenia na liście (`card("listing", …)` z projektu): zdjęcie, tytuł, typ, ranga, cena.
 * Bez zdjęcia ogłoszenia pokazuje zdjęcie przedmiotu z katalogu.
 */
import { useRouter } from 'expo-router';

import { imageUri, useItemImages } from '@/api/images';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { ItemCard } from '@/ui/ItemCard';
import { Tag } from '@/ui/Tag';
import { TrustBadge } from '@/ui/TrustBadge';

import {
  LISTING_STATUS_LABELS,
  LISTING_TYPE_LABELS,
  LISTING_TYPE_TONES,
  formatCoordinates,
  listingPriceLabel,
  listingStatus,
} from '../logic';
import type { Listing } from '../types';

type Props = { listing: Listing; showLocation?: boolean };

export function ListingCard({ listing, showLocation }: Props) {
  const router = useRouter();
  const t = useT();
  const { settings } = useSettings();
  const own = useItemImages('listing', listing.id);
  const ownImage = own.data?.items[0];
  const itemType = listing.component_id != null ? 'component' : 'device';
  const itemId = listing.component_id ?? listing.device_id;
  const fallback = useItemImages(itemType, own.isSuccess && !ownImage ? itemId : null);
  const image = ownImage ?? fallback.data?.items[0];
  const status = listingStatus(listing);

  const extra = [
    t(listingPriceLabel(listing)),
    showLocation && listing.latitude != null && listing.longitude != null
      ? formatCoordinates(listing.latitude, listing.longitude)
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ItemCard
      title={listing.title}
      meta={t(LISTING_TYPE_LABELS[listing.type])}
      metaTone={LISTING_TYPE_TONES[listing.type]}
      extra={extra}
      imageUri={image ? imageUri(settings.serverUrl, image) : null}
      onPress={() => router.push({ pathname: '/listing/[id]', params: { id: String(listing.id) } })}
      tags={
        <>
          <TrustBadge rank={listing.trust_rank} />
          {status !== 'active' ? <Tag label={LISTING_STATUS_LABELS[status]} tone="warn" /> : null}
        </>
      }
    />
  );
}
