/**
 * Karta komponentu lub urządzenia z miniaturą (pierwsze zdjęcie z `/api/images`, w trybie offline
 * z pobranej paczki), rangą zaufania przy nazwie i wyceną lub statusem oferty po prawej.
 */
import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { imageUri, useItemImages } from '@/api/images';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { ItemCard } from '@/ui/ItemCard';
import { TrustBadge } from '@/ui/TrustBadge';
import type { TrustRank } from '@/ui/trust';

import { useLocalImages } from '@/features/offline/api';

import type { ListingType } from '../types';
import { resolveCatalogPrice } from '../valuation';

type Props = {
  type: 'component' | 'device';
  id: number;
  title: string;
  meta?: string | null;
  extra?: string | null;
  rank?: TrustRank;
  category?: string | null;
  medianPrice?: number | string | null;
  hasFreeListing?: boolean;
  activeListingType?: ListingType | null;
  showPrice?: boolean;
};

export function CatalogCard({
  type,
  id,
  title,
  meta,
  extra,
  rank,
  category,
  medianPrice,
  hasFreeListing,
  activeListingType,
  showPrice = true,
}: Props) {
  const router = useRouter();
  const { settings } = useSettings();
  const { colors } = useAppTheme();
  const images = useItemImages(type, id);
  const local = useLocalImages(type, id);
  const first = images.data?.items[0];
  const thumb = settings.offline ? local.data?.[0]?.uri : first ? imageUri(settings.serverUrl, first) : null;
  const price = showPrice
    ? resolveCatalogPrice({
        type,
        id,
        category: category ?? meta,
        name: title,
        medianPrice,
        hasFreeListing,
        activeListingType,
      })
    : null;

  return (
    <ItemCard
      title={title}
      meta={meta}
      extra={extra}
      imageUri={thumb ?? null}
      titleSuffix={rank ? <TrustBadge rank={rank} newTone="good" /> : undefined}
      right={
        price ? (
          <AppText bold raw={!price.translatable} color={colors.accent} style={styles.rightLabel} numberOfLines={1}>
            {price.label}
          </AppText>
        ) : undefined
      }
      onPress={() => router.push(`/${type}/${id}`)}
    />
  );
}

const styles = StyleSheet.create({
  rightLabel: { fontVariant: ['tabular-nums'], textAlign: 'right' },
});
