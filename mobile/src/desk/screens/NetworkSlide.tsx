/**
 * Slajd „Stan sieci” na landingu: liczby i wykresy z danych serwera — ogłoszenia według typu,
 * aktywność w ostatnich 12 tygodniach, komponenty według kategorii, ranking i mapa ogłoszeń.
 */
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import type { Page, UserSummary } from '@/api/types';
import { useApi } from '@/api/useApi';
import { parseApiDate } from '@/features/community/logic';
import type { Listing, ListingType } from '@/features/market/types';
import { useSettings } from '@/settings/SettingsProvider';

import { TileMap } from '../map/TileMap';
import { useDesk } from '../theme/useDesk';
import { formatDate } from '../ui/format';
import { Txt, TYPE_LABEL } from '../ui/kit';

const WEEKS = 12;
const TYPES: ListingType[] = ['sell', 'give', 'trade', 'seek'];

type NetworkData = {
  totals: { users: number; listings: number; components: number; devices: number; instructions: number };
  byType: Record<ListingType, number>;
  weeks: { start: number; created: number; sold: number }[];
  categories: { name: string; count: number }[];
  top: UserSummary[];
  pins: { id: number; lat: number; lng: number; type: ListingType }[];
};

async function allPages<T>(fetchPage: (offset: number) => Promise<Page<T>>): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; ) {
    const page = await fetchPage(offset);
    out.push(...page.items);
    offset += page.items.length;
    if (!page.items.length || offset >= page.total) return out;
  }
}

export function useNetworkData() {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    queryKey: ['desk', 'networkSlide', settings.serverUrl],
    queryFn: async (): Promise<NetworkData> => {
      const total = (path: string) => api<Page<unknown>>(path, { query: { limit: 1 } }).then((p) => p.total);
      const [listings, perCategory, components, devices, instructions, users, top] = await Promise.all([
        allPages((offset) => api<Page<Listing>>('/api/listings', { query: { limit: 200, offset } })),
        // Liczba komponentów w każdej kategorii (serwer może mieć ich dziesiątki tysięcy, więc bez pobierania list).
        api<string[]>('/api/components/categories').then((names) =>
          Promise.all(
            names.map((name) =>
              api<Page<unknown>>('/api/components', { query: { category: name, limit: 1 } }).then((p) => ({ name, count: p.total })),
            ),
          ),
        ),
        total('/api/components'),
        total('/api/devices'),
        total('/api/instructions'),
        total('/api/users'),
        api<Page<UserSummary>>('/api/leaderboard', { query: { limit: 6 } }).then((p) => p.items),
      ]);
      const active = listings.filter((l) => l.is_active);
      const byType = { sell: 0, give: 0, trade: 0, seek: 0 } as Record<ListingType, number>;
      for (const l of active) byType[l.type] += 1;

      // Tygodnie od poniedziałku, najstarszy pierwszy.
      const now = new Date();
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
      const weekMs = 7 * 86_400_000;
      const weeks = Array.from({ length: WEEKS }, (_, i) => ({ start: monday - (WEEKS - 1 - i) * weekMs, created: 0, sold: 0 }));
      const bucket = (t: number) => weeks.find((w) => t >= w.start && t < w.start + weekMs);
      for (const l of listings) {
        const c = bucket(parseApiDate(l.created_at).getTime());
        if (c) c.created += 1;
        if (l.sold_at) {
          const s = bucket(parseApiDate(l.sold_at).getTime());
          if (s) s.sold += 1;
        }
      }

      const counted = perCategory.reduce((n, x) => n + x.count, 0);
      const sorted = [...perCategory, ...(components > counted ? [{ name: 'bez kategorii', count: components - counted }] : [])]
        .filter((x) => x.count > 0)
        .sort((a, b) => b.count - a.count);
      const categories = sorted.length > 8 ? [...sorted.slice(0, 7), { name: 'pozostałe', count: sorted.slice(7).reduce((n, x) => n + x.count, 0) }] : sorted;

      return {
        totals: { users, listings: active.length, components, devices, instructions },
        byType,
        weeks,
        categories,
        top,
        pins: active.filter((l) => l.latitude != null && l.longitude != null).map((l) => ({ id: l.id, lat: l.latitude!, lng: l.longitude!, type: l.type })),
      };
    },
    enabled: !!settings.serverUrl && !settings.offline,
    staleTime: 60_000,
  });
}

function Card({ title, right, children, style }: { title: string; right?: React.ReactNode; children: React.ReactNode; style?: object }) {
  const c = useDesk();
  return (
    <View style={[st.card, { borderColor: c.line, backgroundColor: c.bg }, style]}>
      <View style={st.cardHead}>
        <Txt bold caps size={14} color={c.content}>{title}</Txt>
        {right}
      </View>
      {children}
    </View>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  const c = useDesk();
  return (
    <View style={st.legend}>
      {items.map((x) => (
        <View key={x.label} style={st.legendItem}>
          <View style={[st.sw, { backgroundColor: x.color }]} />
          <Txt size={13} color={c.muted}>{x.label}</Txt>
        </View>
      ))}
    </View>
  );
}

function TypesCard({ d }: { d: NetworkData }) {
  const c = useDesk();
  const sum = TYPES.reduce((n, t) => n + d.byType[t], 0);
  const max = Math.max(1, ...TYPES.map((t) => d.byType[t]));
  return (
    <Card title="Ogłoszenia według typu" style={{ flex: 1 }}>
      <View style={st.stack}>
        {TYPES.filter((t) => d.byType[t] > 0).map((t, i) => (
          <View key={t} style={{ flex: d.byType[t], height: 16, marginLeft: i ? 2 : 0, backgroundColor: c.types[t] }} />
        ))}
        {sum === 0 ? <View style={{ flex: 1, height: 16, backgroundColor: c.line }} /> : null}
      </View>
      <View style={{ gap: 10 }}>
        {TYPES.map((t) => (
          <View key={t} style={st.hRow}>
            <Txt size={14} color={c.muted} style={{ width: 92 }}>{TYPE_LABEL[t]}</Txt>
            <View style={[st.hTrack, { backgroundColor: c.line }]}>
              <View style={{ width: `${(d.byType[t] / max) * 100}%`, height: '100%', backgroundColor: c.types[t] }} />
            </View>
            <Txt bold size={15} style={{ width: 36, textAlign: 'right' }}>{String(d.byType[t])}</Txt>
          </View>
        ))}
      </View>
    </Card>
  );
}

function ActivityCard({ d }: { d: NetworkData }) {
  const c = useDesk();
  const max = Math.max(1, ...d.weeks.map((w) => Math.max(w.created, w.sold)));
  const created = d.weeks.reduce((n, w) => n + w.created, 0);
  const sold = d.weeks.reduce((n, w) => n + w.sold, 0);
  return (
    <Card
      title="Aktywność · 12 tygodni"
      right={<Legend items={[{ color: c.content, label: `nowe ogłoszenia ${created}` }, { color: c.good, label: `sprzedane i oddane ${sold}` }]} />}
      style={{ flex: 2 }}>
      <View style={st.cols}>
        {d.weeks.map((w) => (
          <View key={w.start} style={st.colGroup}>
            <View style={st.colBars}>
              <View style={[st.col, { height: `${(w.created / max) * 100}%`, backgroundColor: c.content }]} />
              <View style={[st.col, { height: `${(w.sold / max) * 100}%`, backgroundColor: c.good }]} />
            </View>
          </View>
        ))}
      </View>
      <View style={[st.axis, { borderTopColor: c.line2 }]}>
        <Txt size={12} color={c.dim}>{formatDate(new Date(d.weeks[0].start).toISOString())}</Txt>
        <Txt size={12} color={c.dim}>ten tydzień</Txt>
      </View>
    </Card>
  );
}

function CategoriesCard({ d }: { d: NetworkData }) {
  const c = useDesk();
  const max = Math.max(1, ...d.categories.map((x) => x.count));
  return (
    <Card title="Komponenty według kategorii" style={{ flex: 1.2 }}>
      <View style={{ gap: 8 }}>
        {d.categories.map((x) => (
          <View key={x.name} style={st.hRow}>
            <Txt size={14} color={c.muted} numberOfLines={1} style={{ width: 150 }}>{x.name}</Txt>
            <View style={[st.hTrack, { backgroundColor: c.line }]}>
              <View style={{ width: `${(x.count / max) * 100}%`, height: '100%', backgroundColor: x.name === 'pozostałe' ? c.dim : c.content }} />
            </View>
            <Txt bold size={15} style={{ width: 64, textAlign: 'right' }}>{x.count.toLocaleString('pl-PL')}</Txt>
          </View>
        ))}
      </View>
    </Card>
  );
}

function RankingCard({ d }: { d: NetworkData }) {
  const c = useDesk();
  const { settings } = useSettings();
  const max = Math.max(1, ...d.top.map((u) => u.points));
  return (
    <Card title="Ranking" style={{ flex: 1 }}>
      <View style={{ gap: 8 }}>
        {d.top.map((u, i) => {
          const me = u.username === settings.username;
          return (
            <View key={u.username} style={st.hRow}>
              <Txt bold size={15} color={i < 3 ? c.accent : c.muted} style={{ width: 22 }}>{String(i + 1)}</Txt>
              <Txt size={14} color={me ? c.accent : c.text} numberOfLines={1} style={{ width: 130 }}>{u.username}</Txt>
              <View style={[st.hTrack, { backgroundColor: c.line }]}>
                <View style={{ width: `${(u.points / max) * 100}%`, height: '100%', backgroundColor: me ? c.accent : c.content }} />
              </View>
              <Txt bold size={14} style={{ width: 56, textAlign: 'right' }}>{`${u.points}`}</Txt>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

export function NetworkSlide() {
  const c = useDesk();
  const q = useNetworkData();
  const d = q.data;
  const tiles: [keyof NetworkData['totals'], string, string][] = [
    ['users', 'warsztatowców', c.content],
    ['listings', 'aktywnych ogłoszeń', c.accent],
    ['components', 'komponentów', c.good],
    ['devices', 'urządzeń', c.content],
    ['instructions', 'instrukcji', c.accent],
  ];
  return (
    <View style={[StyleSheet.absoluteFill, st.net, { backgroundColor: c.panel }]}>
      <View style={st.head}>
        <View>
          <Txt caps size={15} color={c.accent}>Sieć Elektroświadomości</Txt>
          <Txt bold size={40} style={{ lineHeight: 46 }}>Stan sieci</Txt>
        </View>
        <View style={st.tiles}>
          {tiles.map(([k, label, color]) => (
            <View key={k} style={[st.tile, { borderColor: c.line, borderTopColor: color, backgroundColor: c.bg }]}>
              <Txt bold size={40} color={color} style={{ lineHeight: 44 }}>{d ? d.totals[k].toLocaleString('pl-PL') : '…'}</Txt>
              <Txt caps size={12} color={c.muted}>{label}</Txt>
            </View>
          ))}
        </View>
      </View>
      {d ? (
        <>
          <View style={st.row}>
            <TypesCard d={d} />
            <ActivityCard d={d} />
          </View>
          <View style={[st.row, { alignItems: 'flex-start' }]}>
            <CategoriesCard d={d} />
            <RankingCard d={d} />
            <Card title="Ogłoszenia na mapie" right={<Txt size={13} color={c.muted}>{`${d.pins.length}`}</Txt>} style={{ flex: 1 }}>
              <TileMap center={[52.0, 19.3]} zoom={5} rx={1} ry={1} height={260} pinSize={30} pins={d.pins.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, color: c.types[p.type] }))} />
            </Card>
          </View>
        </>
      ) : (
        <Txt size={16} color={q.error ? c.alert : c.muted}>{q.error ? 'Brak połączenia z serwerem.' : '…'}</Txt>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  net: { paddingHorizontal: 64, paddingTop: 40, paddingBottom: 70, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  tile: { minWidth: 150, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1, borderTopWidth: 3 },
  row: { flexDirection: 'row', gap: 16 },
  card: { padding: 18, gap: 14, borderWidth: 1 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  stack: { flexDirection: 'row' },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hTrack: { flex: 1, height: 12 },
  legend: { flexDirection: 'row', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sw: { width: 10, height: 10, borderRadius: 5 },
  cols: { flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 10 },
  colGroup: { flex: 1, height: '100%' },
  colBars: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  col: { flex: 1, minHeight: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, paddingTop: 6 },
});
