/** Elementy ekranów szczegółów: linie `.listline`, dokumentacja, wycena, „Kto ma”, akcje. */
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { openDocUrl } from '@/modules/docs/openDocUrl';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { ItemCard } from '@/ui/ItemCard';
import { useToast } from '@/ui/Toast';

import { usePrices, useItemListings } from '../api';
import { Tag } from '@/ui/Tag';

import { formatPrice, LISTING_TYPE_LABELS, sortDocs } from '../logic';
import type { DocLink, ListingType } from '../types';
import { resolveCatalogPrice } from '../valuation';
import { PriceHistoryChart } from './PriceHistoryChart';
import { ErrorCard, Loading } from './StateViews';

/** Linia `Etykieta: wartość` z dolną kreską. Wartość z bazy, bez tłumaczenia. */
export function DetailLine({ label, value, last }: { label: string; value: string | null | undefined; last?: boolean }) {
  const { colors } = useAppTheme();
  const t = useT();
  return (
    <View style={[styles.line, !last && { borderBottomWidth: 1, borderBottomColor: colors.line }]}>
      <AppText raw style={styles.lineText}>
        {`${t(label)}: `}
        <AppText raw bold style={styles.lineText}>
          {value?.trim() ? value : '—'}
        </AppText>
      </AppText>
    </View>
  );
}

/** Pole klikalne w linii (`.listline button`): akcent, bez tła. */
export function LinkLine({ children, onPress, right }: { children: ReactNode; onPress: () => void; right?: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.line, styles.between, { borderBottomWidth: 1, borderBottomColor: colors.line }]}>
      <Pressable accessibilityRole="link" onPress={onPress} style={styles.flex} hitSlop={4}>
        {children}
      </Pressable>
      {right}
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <AppText variant="h2" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </>
  );
}

export function DocsCard({ docs }: { docs: readonly DocLink[] }) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const sorted = sortDocs(docs);
  async function open(url: string) {
    const result = await openDocUrl(url);
    if (result !== 'opened') toast.show('Nie udało się otworzyć linku.');
  }
  return (
    <Card>
      {sorted.length === 0 ? <AppText variant="p">Brak linków do dokumentacji.</AppText> : null}
      {sorted.map((doc, i) => (
        <Pressable
          key={`${doc.source}-${doc.url}`}
          accessibilityRole="link"
          onPress={() => open(doc.url)}
          style={[styles.doc, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}
        >
          <AppText bold color={colors.accent}>
            {doc.source === 'manufacturer' ? 'Dokumentacja producenta ↗' : 'AllDatasheet ↗'}
          </AppText>
          {doc.source === 'alldatasheet' ? (
            <AppText variant="p">AllDatasheet: podgląd zapasowy, bez pobierania pliku.</AppText>
          ) : null}
        </Pressable>
      ))}
    </Card>
  );
}

/** Wycena: mediany 7 dni / 30 dni / całość, podaż i popyt oraz wykres historii cen. */
export function PricesCard({
  type,
  id,
  name,
  category,
  medianPrice,
  hasFreeListing,
  activeListingType,
}: {
  type: 'component' | 'device';
  id: number;
  name?: string;
  category?: string | null;
  medianPrice?: number | string | null;
  hasFreeListing?: boolean;
  activeListingType?: ListingType | null;
}) {
  const t = useT();
  const prices = usePrices(type, id);
  if (prices.isPending) return <Loading />;
  if (prices.isError) return <ErrorCard error={prices.error} onRetry={() => prices.refetch()} />;
  const { medians, supply, demand } = prices.data;
  const line = [
    `${t('7 dni')} ${formatPrice(medians.week?.median_price)}`,
    `${t('30 dni')} ${formatPrice(medians.month?.median_price)}`,
    `${t('całość')} ${formatPrice(medians.all?.median_price)}`,
  ].join(' · ');
  const rawBase = medians.month?.median_price ?? medians.all?.median_price ?? medians.week?.median_price ?? medianPrice;
  const resolved = resolveCatalogPrice({
    type,
    id,
    category,
    name,
    medianPrice: rawBase,
    hasFreeListing,
    activeListingType,
  });
  const hasMedians = Boolean(medians.week || medians.month || medians.all);
  const headline = hasMedians
    ? `${t('Mediana')}: ${line}`
    : resolved.kind === 'real'
      ? `${t('Cena z ofert')}: ${resolved.label}`
      : resolved.kind === 'offer'
        ? `${t('Oferta na markecie')}: ${t(resolved.label)}`
        : `${t('Wycena orientacyjna')}: ${resolved.label}`;
  return (
    <>
      <Card>
        <AppText raw>{headline}</AppText>
        <AppText raw variant="p">
          {`${t('Podaż')}: ${supply.listings + supply.inventory_users} · ${t('popyt')}: ${demand.listings}`}
        </AppText>
      </Card>
      <PriceHistoryChart id={id} name={name ?? String(id)} basePrice={resolved.amount} />
    </>
  );
}

/**
 * „Kto ma”: liczba osób z przedmiotem w publicznym zapasie (z wyceny) i aktywne ogłoszenia
 * oddam / sprzedam / wymienię. Backend nie podaje nicków osób z zapasem dla pojedynczego przedmiotu.
 */
export function WhoHas({ type, id }: { type: 'component' | 'device'; id: number }) {
  const router = useRouter();
  const t = useT();
  const listings = useItemListings(type, id);
  const prices = usePrices(type, id);
  const holders = prices.data?.supply.inventory_users;

  return (
    <>
      {holders !== undefined ? (
        <AppText raw variant="p">{`${t('Osoby z tym przedmiotem w publicznym asortymencie')}: ${holders}`}</AppText>
      ) : null}
      {listings.isPending ? <Loading /> : null}
      {listings.isError ? <ErrorCard error={listings.error} onRetry={() => listings.refetch()} /> : null}
      {listings.data?.length === 0 ? <AppText variant="p">Brak aktywnych ogłoszeń z tym przedmiotem.</AppText> : null}
      {listings.data?.map((listing) => (
        <ItemCard
          key={listing.id}
          noImage
          title={listing.title}
          meta={`${listing.seller.username} · ${t(LISTING_TYPE_LABELS[listing.type])}${
            listing.type === 'sell' ? ` · ${formatPrice(listing.price)}` : ''
          }`}
          tags={<Tag label={LISTING_TYPE_LABELS[listing.type]} />}
          onPress={() => router.push(`/listing/${listing.id}`)}
        />
      ))}
    </>
  );
}

/** Rząd przycisków `.actions`. */
export function Actions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

/** Dwukolumnowy rząd akcji katalogu (`.catalog-actions`): „Dodaj do zapasu” i „Zaproponuj zmianę”. */
export function CatalogActions({ children }: { children: ReactNode }) {
  return <View style={styles.catalogActions}>{children}</View>;
}

const styles = StyleSheet.create({
  line: { paddingVertical: 10 },
  lineText: { fontSize: 11, lineHeight: 17 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  doc: { paddingVertical: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  catalogActions: { flexDirection: 'row', gap: 7, marginTop: 13, marginBottom: 7 },
});
