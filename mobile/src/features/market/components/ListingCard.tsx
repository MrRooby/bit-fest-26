/**
 * Karta ogłoszenia na liście: 3-kolumnowy układ (miniatura 64×64, tytuł z rangą zaufania,
 * prawa kolumna z ceną lub typem ogłoszenia oraz szacowaną wartością dla ogłoszeń bez ceny).
 * Bez zdjęcia ogłoszenia pokazuje zdjęcie przedmiotu z katalogu.
 */
import { useRouter } from 'expo-router';
import { ImageOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { imageUri, useItemImages } from '@/api/images';
import { useSettings } from '@/settings/SettingsProvider';
import { toneColor } from '@/theme/tones';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { RemoteImage } from '@/ui/RemoteImage';
import { Tag } from '@/ui/Tag';
import { TrustBadge } from '@/ui/TrustBadge';

import { estimateCatalogPrice } from '@/features/catalog/valuation';

import { usePrices } from '../api';
import {
  LISTING_STATUS_LABELS,
  duckValuationEstimate,
  formatCoordinates,
  formatPrice,
  listingRightColumn,
  listingStatus,
  pickMedian,
} from '../logic';
import type { Listing } from '../types';

type Props = { listing: Listing; showLocation?: boolean };

export function ListingCard({ listing, showLocation }: Props) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const own = useItemImages('listing', listing.id);
  const ownImage = own.data?.items[0];
  const itemType = listing.component_id != null ? 'component' : 'device';
  const itemId = listing.component_id ?? listing.device_id;
  const fallback = useItemImages(itemType, own.isSuccess && !ownImage ? itemId : null);
  const image = ownImage ?? fallback.data?.items[0];
  const uri = image ? imageUri(settings.serverUrl, image) : null;
  const status = listingStatus(listing);
  const right = listingRightColumn(listing);
  const prices = usePrices(itemType, !right.isPrice && itemId != null ? itemId : null);
  const median = !right.isPrice ? pickMedian(prices.data?.medians) : null;
  const estimate = !right.isPrice
    ? (median ??
        duckValuationEstimate(listing.description) ??
        (itemId != null ? estimateCatalogPrice(itemType, itemId, null, listing.title) : null))
    : null;
  const coords =
    showLocation && listing.latitude != null && listing.longitude != null
      ? formatCoordinates(listing.latitude, listing.longitude)
      : null;

  return (
    <Card
      onPress={() => router.push({ pathname: '/listing/[id]', params: { id: String(listing.id) } })}
      accessibilityLabel={listing.title}
    >
      <View style={styles.row}>
        {uri ? (
          <RemoteImage uri={uri} style={[styles.thumb, { borderColor: colors.line }]} />
        ) : (
          <View style={[styles.thumb, styles.empty, { borderColor: colors.line, backgroundColor: colors.panel2 }]}>
            <ImageOff size={20} color={colors.muted} />
          </View>
        )}
        <View style={styles.center}>
          <View style={styles.titleRow}>
            <AppText variant="title" raw numberOfLines={2} style={styles.title}>
              {listing.title}
            </AppText>
            <TrustBadge rank={listing.trust_rank} />
          </View>
          {status !== 'active' || coords ? (
            <View style={styles.secondaryRow}>
              {status !== 'active' ? <Tag label={LISTING_STATUS_LABELS[status]} tone="warn" /> : null}
              {coords ? (
                <AppText raw variant="small" color={colors.muted} numberOfLines={1}>
                  {coords}
                </AppText>
              ) : null}
            </View>
          ) : null}
        </View>
        <View style={styles.right}>
          <AppText
            bold
            raw={right.isPrice}
            color={toneColor(colors, right.tone)}
            style={styles.rightPrimary}
            numberOfLines={1}
          >
            {right.text}
          </AppText>
          {estimate != null ? (
            <AppText raw variant="small" color={colors.muted} style={styles.rightEstimate} numberOfLines={1}>
              {`~${formatPrice(estimate)}`}
            </AppText>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 64, height: 64, borderWidth: 1 },
  empty: { alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1 },
  secondaryRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  right: { minWidth: 88, alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  rightPrimary: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  rightEstimate: { textAlign: 'right', fontVariant: ['tabular-nums'] },
});
