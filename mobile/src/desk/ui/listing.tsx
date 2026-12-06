/** Ogłoszenie w widoku PC: cena jak w atrapie, wiersz listy, kafelek i mała karta. */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useCatalogItem } from '@/features/market/api';
import type { Listing } from '@/features/market/types';

import { CITIES, useDeskState } from '../state';
import { useDesk } from '../theme/useDesk';
import { distanceKm, formatKm, formatPrice } from './format';
import { Icon, Txt, TypeTag } from './kit';
import { Photo } from './Photo';

export function priceText(l: Pick<Listing, 'type' | 'price'>): string {
  if (l.type === 'sell') return l.price != null ? formatPrice(l.price) : '—';
  if (l.type === 'give') return 'za darmo';
  if (l.type === 'trade') return 'wymiana';
  return 'szuka';
}

export function PriceText({ listing, size = 28 }: { listing: Pick<Listing, 'type' | 'price'>; size?: number }) {
  const c = useDesk();
  const other = listing.type === 'seek' || listing.type === 'trade';
  const color = listing.type === 'give' ? c.good : other ? c.accent : c.accent;
  return <Txt bold size={other ? Math.round(size * 0.65) : size} color={color}>{priceText(listing)}</Txt>;
}

/** Odległość ogłoszenia od wybranego miasta albo `null`, gdy brak lokalizacji. */
export function useDistance(l: { latitude?: number | null; longitude?: number | null }): string | null {
  const { where } = useDeskState();
  if (l.latitude == null || l.longitude == null) return null;
  return formatKm(distanceKm(CITIES[where], [l.latitude, l.longitude]));
}

function Dist({ listing }: { listing: Listing }) {
  const c = useDesk();
  const d = useDistance(listing);
  if (!d) return null;
  return (
    <View style={st.dist}>
      <Icon name="where" size={16} color={c.content} />
      <Txt size={15}>{d}</Txt>
    </View>
  );
}

function ItemName({ listing }: { listing: Listing }) {
  const c = useDesk();
  const kind = listing.device_id ? 'device' : listing.component_id ? 'component' : null;
  const item = useCatalogItem(kind, listing.device_id ?? listing.component_id);
  return item.data ? <Txt size={13} color={c.muted}>{item.data.name}</Txt> : null;
}

/** Pola ogłoszenia potrzebne małej karcie (pasuje też do ogłoszeń z modułu katalogu). */
export type MiniListing = Pick<Listing, 'id' | 'type' | 'title' | 'price' | 'seller' | 'device_id'> & { latitude?: number | null; longitude?: number | null };

const listingPhoto = (l: MiniListing) =>
  l.device_id ? { type: 'listing' as const, id: l.id, fallback: { type: 'device' as const, id: l.device_id } } : { type: 'listing' as const, id: l.id };

export function ListingRow({ listing }: { listing: Listing }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <Pressable
      testID="duck-listing-row"
      onPress={() => router.push(`/listing/${listing.id}`)}
      style={({ hovered }: { hovered?: boolean }) => [st.row, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <Photo testID="duck-listing-photo" {...listingPhoto(listing)} style={st.rowPh} />
      <View style={st.rowBody}>
        <TypeTag type={listing.type} />
        <Txt bold size={20}>{listing.title}</Txt>
        <View style={st.dist}>
          <Icon name="user" size={15} color={c.muted} />
          <Txt size={15} color={c.muted}>{listing.seller.username}</Txt>
        </View>
        <ItemName listing={listing} />
      </View>
      <View style={[st.rowSide, { borderLeftColor: c.line }]}>
        <Dist listing={listing} />
        <PriceText listing={listing} />
      </View>
    </Pressable>
  );
}

export function ListingTile({ listing }: { listing: Listing }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <Pressable
      testID="duck-listing-row"
      onPress={() => router.push(`/listing/${listing.id}`)}
      style={({ hovered }: { hovered?: boolean }) => [st.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <Photo testID="duck-listing-photo" {...listingPhoto(listing)} style={st.tilePh} />
      <View style={st.tileBody}>
        <TypeTag type={listing.type} />
        <Txt bold size={17} numberOfLines={2}>{listing.title}</Txt>
        <Txt size={13} color={c.muted}>{listing.seller.username}</Txt>
        <View style={st.tileFoot}>
          <Dist listing={listing} />
          <PriceText listing={listing} size={20} />
        </View>
      </View>
    </Pressable>
  );
}

export function ListingMini({ listing }: { listing: MiniListing }) {
  const c = useDesk();
  const router = useRouter();
  const d = useDistance(listing);
  return (
    <Pressable
      onPress={() => router.push(`/listing/${listing.id}`)}
      style={({ hovered }: { hovered?: boolean }) => [st.mini, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <Photo {...listingPhoto(listing)} style={st.miniPh} iconSize={26} />
      <View style={{ flex: 1, gap: 4 }}>
        <TypeTag type={listing.type} />
        <Txt bold size={16} numberOfLines={1}>{listing.title}</Txt>
        <Txt size={13} color={c.muted}>{[listing.seller.username, d].filter(Boolean).join(' · ')}</Txt>
      </View>
      <PriceText listing={listing} size={17} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', borderWidth: 1, minHeight: 180 },
  rowPh: { width: 280, alignSelf: 'stretch' },
  rowBody: { flex: 1, paddingVertical: 18, paddingHorizontal: 22, gap: 8 },
  rowSide: { paddingVertical: 18, paddingHorizontal: 24, justifyContent: 'space-between', alignItems: 'flex-end', borderLeftWidth: 1, minWidth: 200 },
  dist: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tile: { borderWidth: 1, flexBasis: 300, flexGrow: 1, maxWidth: 420 },
  tilePh: { height: 190 },
  tileBody: { padding: 14, gap: 6, flex: 1 },
  tileFoot: { marginTop: 'auto', paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, borderWidth: 1, marginBottom: 8 },
  miniPh: { width: 72, height: 72 },
});
