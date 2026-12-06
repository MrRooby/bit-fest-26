/** Katalog na PC: przełącznik urządzenia / komponenty, kategorie, wyszukiwarka, kafelki albo lista. */
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useComponentList, useDeviceList } from '@/features/catalog/api';
import { buildCategoryTree, matchesCategoryFilter } from '@/features/catalog/logic';
import { resolveCatalogPrice } from '@/features/catalog/valuation';
import { TRUST_RANK_LABELS, type TrustRank } from '@/ui/trust';

import { DeskPage } from '../shell/DeskPage';
import { useDeskState, type ViewMode } from '../state';
import { useDesk } from '../theme/useDesk';
import { Btn, Chip, Empty, PageHead, QueryGate, Seg, Tag, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { SearchBar } from '../ui/SearchBar';

type Kind = 'devices' | 'components';

function RankPill({ rank }: { rank: TrustRank }) {
  const c = useDesk();
  const tone = rank === 'confirmed' ? c.content : c.good;
  return (
    <View style={[st.pill, { borderColor: tone }]}>
      <Txt caps size={12} color={tone}>
        {TRUST_RANK_LABELS[rank]}
      </Txt>
    </View>
  );
}

/** Dociąga wszystkie strony listy (katalog ma kilkaset wpisów). */
function useAll<T>(q: { data?: { pages: { items: T[] }[] }; hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }) {
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
}

export function DeskCatalog({ initialKind = 'devices' }: { initialKind?: Kind }) {
  const c = useDesk();
  const router = useRouter();
  const { views, setView } = useDeskState();
  const view = views.catalog === 'list' ? 'list' : 'tiles';
  const [kind, setKind] = useState<Kind>(initialKind);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [cat, setCat] = useState('');
  const devQ = useDeviceList({ q: '', group: '', category: '', trust: '' }, kind === 'devices');
  const compQ = useComponentList({ q: '', group: '', category: '', trust: '' }, kind === 'components');
  const devices = useAll(devQ);
  const comps = useAll(compQ);

  const isDev = kind === 'devices';
  const categoryTree = useMemo(
    () => buildCategoryTree(isDev ? 'device' : 'component', (isDev ? devices : comps).map((x) => x.category)),
    [isDev, devices, comps],
  );
  const selectedGroup = group ? categoryTree.find((g) => g.name === group) : undefined;
  const showSubcats = !!selectedGroup && selectedGroup.categories.length > 1;
  const query = q.trim().toLowerCase();
  const devItems = devices.filter(
    (d) =>
      matchesCategoryFilter('device', d.category, group, cat) &&
      (!query || `${d.manufacturer} ${d.model} ${d.category ?? ''}`.toLowerCase().includes(query)),
  );
  const compItems = comps.filter(
    (x) =>
      matchesCategoryFilter('component', x.category, group, cat) &&
      (!query || `${x.part_number} ${x.name} ${x.manufacturer ?? ''} ${x.category ?? ''}`.toLowerCase().includes(query)),
  );
  const devName = (d: { manufacturer: string; model: string }) => (d.model.startsWith(d.manufacturer) ? d.model : `${d.manufacturer} ${d.model}`);
  const loading = isDev ? devQ.isLoading : compQ.isLoading;
  const error = isDev ? devQ.error : compQ.error;
  const count = isDev ? devItems.length : compItems.length;

  return (
    <DeskPage>
      <PageHead title="Katalog">
        <SearchBar value={q} onChange={setQ} placeholder={isDev ? 'szukaj urządzenia: producent, model' : 'szukaj części: oznaczenie, nazwa'} />
        <View style={{ flex: 1 }} />
        <Seg<Kind>
          value={kind}
          onChange={(k) => {
            setKind(k);
            setGroup('');
            setCat('');
          }}
          options={[
            { key: 'devices', icon: 'device', label: 'Urządzenia' },
            { key: 'components', icon: 'chip', label: 'Komponenty' },
          ]}
        />
        <Seg<ViewMode> value={view} onChange={(m) => setView('catalog', m)} options={[{ key: 'tiles', icon: 'grid', title: 'Kafelki' }, { key: 'list', icon: 'list', title: 'Lista' }]} />
        <Btn ghost icon="scan" label="Skanuj" href="/scanner" />
        <Btn icon="plus" label="Dodaj" href={isDev ? '/device/edit' : '/component/edit'} />
      </PageHead>
      <View style={[st.chips, !showSubcats && { marginBottom: 22 }]}>
        <Chip
          label="Wszystkie"
          active={!group && !cat}
          onPress={() => {
            setGroup('');
            setCat('');
          }}
        />
        {categoryTree.map((g) => (
          <Chip
            key={g.name}
            label={g.name}
            active={group === g.name}
            onPress={() => {
              setGroup(g.name);
              setCat('');
            }}
          />
        ))}
        <View style={{ flex: 1 }} />
        <Txt caps size={13} color={c.muted}>{`${count} ${isDev ? 'urządzeń' : 'komponentów'}`}</Txt>
      </View>
      {showSubcats ? (
        <View style={[st.chips, { marginBottom: 22 }]}>
          <Chip label="Wszystkie w grupie" active={!cat} onPress={() => setCat('')} />
          {selectedGroup.categories.map((x) => (
            <Chip key={x} label={x} active={x === cat} onPress={() => setCat(x)} />
          ))}
        </View>
      ) : null}
      <QueryGate loading={loading} error={error}>
        {count === 0 ? (
          <Empty text="Brak wyników." />
        ) : isDev ? (
          view === 'tiles' ? (
            <View style={st.tiles}>
              {devItems.map((d) => {
                const name = devName(d);
                const price = resolveCatalogPrice({
                  type: 'device',
                  id: d.id,
                  category: d.category,
                  name,
                  medianPrice: d.median_price,
                  hasFreeListing: d.has_free_listing,
                  activeListingType: d.active_listing_type,
                });
                return (
                  <Pressable key={d.id} onPress={() => router.push(`/device/${d.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                    <Photo type="device" id={d.id} icon="device" style={{ height: 180 }} />
                    <View style={st.tileBody}>
                      <View style={st.titleRow}>
                        <Txt bold size={17} numberOfLines={2} style={st.titleShrink}>{name}</Txt>
                        <RankPill rank={d.trust_rank} />
                      </View>
                      <View style={st.tileFoot}>
                        <Txt size={13} color={c.muted} style={st.titleShrink} numberOfLines={1}>{d.category || 'inne'}</Txt>
                        <Txt bold size={16} color={c.accent} style={st.priceText} numberOfLines={1}>{price.label}</Txt>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {devItems.map((d) => {
                const name = devName(d);
                const price = resolveCatalogPrice({
                  type: 'device',
                  id: d.id,
                  category: d.category,
                  name,
                  medianPrice: d.median_price,
                  hasFreeListing: d.has_free_listing,
                  activeListingType: d.active_listing_type,
                });
                return (
                  <Pressable key={d.id} onPress={() => router.push(`/device/${d.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.row, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                    <Photo type="device" id={d.id} icon="device" style={{ width: 140, height: 90 }} />
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <View style={st.titleRow}>
                        <Txt bold size={18} style={st.titleShrink}>{name}</Txt>
                        <RankPill rank={d.trust_rank} />
                      </View>
                      <Txt size={14} color={c.muted}>{d.category || 'inne'}</Txt>
                    </View>
                    <View style={st.rowRight}>
                      <Txt caps size={12} color={c.muted}>urządzenie</Txt>
                      <Txt bold size={17} color={c.accent} style={st.priceText} numberOfLines={1}>{price.label}</Txt>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )
        ) : view === 'tiles' ? (
          <View style={st.tiles}>
            {compItems.map((x) => {
              const price = resolveCatalogPrice({
                type: 'component',
                id: x.id,
                category: x.category,
                name: x.name,
                medianPrice: x.median_price,
                hasFreeListing: x.has_free_listing,
                activeListingType: x.active_listing_type,
              });
              return (
                <Pressable key={x.id} onPress={() => router.push(`/component/${x.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                  <Photo type="component" id={x.id} icon="chip" iconSize={46} style={st.chipArt} />
                  <View style={st.tileBody}>
                    <Txt bold size={17} color={c.accent}>{x.part_number}</Txt>
                    <View style={st.titleRow}>
                      <Txt size={15} numberOfLines={2} style={st.titleShrink}>{x.name}</Txt>
                      <RankPill rank={x.trust_rank} />
                    </View>
                    <View style={st.tileFoot}>
                      <Txt size={13} color={c.muted} style={st.titleShrink} numberOfLines={1}>{[x.manufacturer, x.category].filter(Boolean).join(' · ')}</Txt>
                      <Txt bold size={16} color={c.accent} style={st.priceText} numberOfLines={1}>{price.label}</Txt>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {compItems.map((x) => {
              const price = resolveCatalogPrice({
                type: 'component',
                id: x.id,
                category: x.category,
                name: x.name,
                medianPrice: x.median_price,
                hasFreeListing: x.has_free_listing,
                activeListingType: x.active_listing_type,
              });
              return (
                <Pressable key={x.id} onPress={() => router.push(`/component/${x.id}`)} style={({ hovered }: { hovered?: boolean }) => [st.row, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
                  <Photo type="component" id={x.id} icon="chip" iconSize={28} style={{ width: 80, height: 60 }} />
                  <Txt bold size={17} color={c.accent} style={{ width: 220 }}>{x.part_number}</Txt>
                  <View style={[st.titleRow, { flex: 1, minWidth: 0 }]}>
                    <Txt size={15} style={st.titleShrink}>{x.name}</Txt>
                    <RankPill rank={x.trust_rank} />
                  </View>
                  <Txt size={13} color={c.muted}>{x.manufacturer ?? ''}</Txt>
                  {x.category ? <Tag label={x.category} /> : null}
                  <Txt bold size={17} color={c.accent} style={[st.priceText, st.rowPrice]} numberOfLines={1}>{price.label}</Txt>
                </Pressable>
              );
            })}
          </View>
        )}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  tile: { width: 260, borderWidth: 1 },
  tileBody: { flex: 1, padding: 14, gap: 6 },
  tileFoot: { marginTop: 'auto', paddingTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chipArt: { height: 140 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 18, padding: 12, borderWidth: 1 },
  rowRight: { minWidth: 110, alignItems: 'flex-end', gap: 2 },
  rowPrice: { minWidth: 96 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  titleShrink: { flexShrink: 1 },
  pill: { paddingVertical: 2, paddingHorizontal: 8, borderWidth: 1 },
  priceText: { fontVariant: ['tabular-nums'], textAlign: 'right' },
});
