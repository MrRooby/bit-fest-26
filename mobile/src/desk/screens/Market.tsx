/** Market na PC: lista, kafelki albo mapa ogłoszeń; filtr typu, wyszukiwarka, odległość od miasta. */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useUnreadCount } from '@/features/community/api';
import { useListings } from '@/features/market/api';
import type { Listing, ListingType } from '@/features/market/types';

import { TileMap } from '../map/TileMap';
import { DeskPage } from '../shell/DeskPage';
import { CITIES, useDeskState, type ViewMode } from '../state';
import { useDesk } from '../theme/useDesk';
import { distanceKm } from '../ui/format';
import { Btn, Chip, Empty, PageHead, QueryGate, Seg, Txt, TYPE_LABEL } from '../ui/kit';
import { ListingMini, ListingRow, ListingTile } from '../ui/listing';
import { SearchBar } from '../ui/SearchBar';

const TYPES: ListingType[] = ['sell', 'give', 'seek', 'trade'];

/** Wszystkie aktywne ogłoszenia (dociąga kolejne strony). */
function useAllListings() {
  const q = useListings({ type: null, includeClosed: false, componentId: null, deviceId: null });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  return { ...q, items };
}

export function DeskMarket() {
  const c = useDesk();
  const { where, views, setView } = useDeskState();
  const view = views.market ?? 'list';
  const [q, setQ] = useState('');
  const [type, setType] = useState<ListingType | 'all'>('all');
  const [pin, setPin] = useState<number | null>(null);
  const unread = useUnreadCount().data ?? 0;
  const all = useAllListings();

  const items = useMemo(() => {
    const query = q.trim().toLowerCase();
    const from = CITIES[where];
    const dist = (l: Listing) => (l.latitude != null && l.longitude != null ? distanceKm(from, [l.latitude, l.longitude]) : Infinity);
    return all.items
      .filter((l) => (type === 'all' || l.type === type) && (!query || `${l.title} ${l.seller.username} ${l.description ?? ''}`.toLowerCase().includes(query)))
      .sort((a, b) => dist(a) - dist(b));
  }, [all.items, q, type, where]);

  const selected = items.find((l) => l.id === pin);

  return (
    <DeskPage>
      <PageHead title="Market">
        <SearchBar value={q} onChange={setQ} placeholder="szukaj: nazwa, część, użytkownik" withWhere />
        <View style={{ flex: 1 }} />
        <Seg<ViewMode>
          value={view}
          onChange={(m) => setView('market', m)}
          options={[
            { key: 'list', icon: 'list', title: 'Lista' },
            { key: 'tiles', icon: 'grid', title: 'Kafelki' },
            { key: 'map', icon: 'map', title: 'Mapa' },
          ]}
        />
        <Btn ghost icon="message" label={unread ? `Rozmowy · ${unread}` : 'Rozmowy'} href="/conversations" />
        <Btn icon="plus" label="Wystaw" href="/listing/edit" />
      </PageHead>
      <View style={st.chips}>
        <Chip label="wszystkie" active={type === 'all'} onPress={() => setType('all')} />
        {TYPES.map((t) => (
          <Chip key={t} label={TYPE_LABEL[t]} tone={c.types[t]} active={type === t} onPress={() => setType(t)} />
        ))}
        <View style={{ flex: 1 }} />
        <Txt caps size={13} color={c.muted}>{`od ${where} · ${items.length} ogłoszeń`}</Txt>
      </View>
      <QueryGate loading={all.isLoading} error={all.error}>
        {items.length === 0 ? (
          <Empty text="Brak w markecie." />
        ) : view === 'map' ? (
          <View>
            <TileMap
              center={[52.05, 19.3]}
              zoom={7}
              rx={4}
              ry={3}
              height={760}
              pinSize={50}
              here={{ lat: CITIES[where][0], lng: CITIES[where][1], label: where }}
              pins={items
                .filter((l) => l.latitude != null && l.longitude != null)
                .map((l) => ({ id: l.id, lat: l.latitude!, lng: l.longitude!, color: c.types[l.type], active: pin === l.id, onPress: () => setPin(l.id) }))}
            />
            {selected ? (
              <View style={[st.mapCard, { backgroundColor: c.bg, borderColor: c.contentLine }]}>
                <ListingMini listing={selected} />
                <Btn label="Otwórz ogłoszenie" icon="arrow" href={`/listing/${selected.id}`} />
              </View>
            ) : null}
          </View>
        ) : view === 'tiles' ? (
          <View style={st.tiles}>{items.map((l) => <ListingTile key={l.id} listing={l} />)}</View>
        ) : (
          <View style={{ gap: 12 }}>{items.map((l) => <ListingRow key={l.id} listing={l} />)}</View>
        )}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 22, flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  mapCard: { position: 'absolute', left: 20, bottom: 20, width: 460, padding: 14, borderWidth: 1 },
});
