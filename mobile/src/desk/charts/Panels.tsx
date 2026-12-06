/**
 * Wykresy w oknach urządzenia i komponentu (jak w atrapie, na prawdziwych danych):
 * dostępność w promieniu od miasta i ceny sprzedaży w wybranym okresie.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Line } from 'react-native-svg';

import { describeError } from '@/api/client';
import { parseApiDate } from '@/features/community/logic';

import { CITIES, RADII, useDeskState, type Period } from '../state';
import { useDesk } from '../theme/useDesk';
import { formatDate, formatPrice } from '../ui/format';
import { Txt, TYPE_LABEL } from '../ui/kit';
import { Select } from '../ui/Select';
import { median, useNearby, usePriceHistory, type ItemKind } from './api';

function Panel({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  const c = useDesk();
  return (
    <View style={[st.panel, { borderColor: c.line, backgroundColor: c.panel }]}>
      <View style={st.head}>
        <Txt bold caps size={16} color={c.content}>{title}</Txt>
        {right}
      </View>
      {children}
    </View>
  );
}

export function AvailabilityPanel({ kind, id }: { kind: ItemKind; id: number }) {
  const c = useDesk();
  const { where, setWhere, radius, setRadius } = useDeskState();
  const q = useNearby(kind, id, CITIES[where], radius);
  const d = q.data;
  const supply = d ? d.counts.give + d.counts.sell + d.counts.trade : 0;
  const segs = d ? (['give', 'sell', 'trade'] as const).filter((t) => d.counts[t] > 0) : [];
  return (
    <Panel title="Dostępność">
      <View style={st.radius}>
        <Select value={where} onChange={setWhere} options={Object.keys(CITIES).map((k) => ({ value: k, label: k }))} style={{ width: 170 }} />
        <View style={st.steps}>
          {RADII.map((r) => {
            const on = r === radius;
            return (
              <Pressable key={r} onPress={() => setRadius(r)} style={[st.step, { borderColor: on ? c.content : c.line2, backgroundColor: on ? c.contentSoft : 'transparent' }]}>
                <Txt size={14} bold={on} color={on ? c.content : c.muted}>{`${r}`}</Txt>
              </Pressable>
            );
          })}
          <Txt size={14} color={c.muted}>km</Txt>
        </View>
      </View>
      {q.error ? (
        <Txt size={15} color={c.alert}>{describeError(q.error)}</Txt>
      ) : !d ? (
        <Txt size={15} color={c.muted}>…</Txt>
      ) : (
        <>
          <View style={st.hero}>
            <Txt bold size={48} style={{ lineHeight: 52 }}>{String(supply)}</Txt>
            <Txt size={16} color={c.muted}>{`ofert w promieniu ${radius} km · ${d.counts.seek} szuka`}</Txt>
          </View>
          {supply > 0 ? (
            <>
              <View style={st.stack}>
                {segs.map((t, i) => (
                  <View key={t} style={{ flex: d.counts[t], height: 14, backgroundColor: c.types[t], marginLeft: i ? 2 : 0 }} />
                ))}
              </View>
              <View style={st.labels}>
                {segs.map((t) => (
                  <View key={t} style={st.label}>
                    <View style={[st.sw, { backgroundColor: c.types[t] }]} />
                    <Txt size={14} color={c.muted}>{TYPE_LABEL[t]}</Txt>
                    <Txt bold size={14}>{String(d.counts[t])}</Txt>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Txt size={15} color={c.muted}>Brak ofert w tym promieniu.</Txt>
          )}
          {d.nearest.length ? (
            <View style={{ marginTop: 6 }}>
              {d.nearest.map((o) => (
                <View key={o.id} style={[st.near, { borderTopColor: c.line }]}>
                  <View style={[st.sw, { backgroundColor: c.types[o.type] }]} />
                  <Txt size={15} style={{ flex: 1 }} numberOfLines={1}>{o.seller.username}</Txt>
                  <Txt size={14} color={c.muted}>{`${TYPE_LABEL[o.type]}${o.price != null && o.type === 'sell' ? ` · ${formatPrice(o.price)}` : ''}`}</Txt>
                  <Txt bold size={15}>{`${Math.max(1, Math.round(o.distance_km))} km`}</Txt>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
    </Panel>
  );
}

const PERIODS: { key: Period; label: string; days: number | null }[] = [
  { key: '7', label: '7 dni', days: 7 },
  { key: '30', label: '30 dni', days: 30 },
  { key: '90', label: '90 dni', days: 90 },
  { key: '365', label: 'rok', days: 365 },
  { key: 'all', label: 'całość', days: null },
];

const W = 640;
const H = 200;

export function PricePanel({ kind, id }: { kind: ItemKind; id: number }) {
  const c = useDesk();
  const { period, setPeriod } = useDeskState();
  const q = usePriceHistory(kind, id);
  const p = PERIODS.find((x) => x.key === period)!;

  // Chwila otwarcia okna jako „teraz” (stała w czasie renderów).
  const [now] = useState(() => Date.now());
  const view = useMemo(() => {
    const sales = (q.data ?? []).map((s) => ({ t: parseApiDate(s.sold_at).getTime(), price: s.price }));
    const from = p.days ? now - p.days * 86_400_000 : sales.length ? sales[0].t : now;
    const inPeriod = sales.filter((s) => s.t >= from);
    const prev = p.days ? sales.filter((s) => s.t >= from - p.days! * 86_400_000 && s.t < from) : [];
    const med = median(inPeriod.map((s) => s.price));
    const prevMed = median(prev.map((s) => s.price));
    // Mediana w przedziałach czasu (do 12), żeby linia nie skakała po pojedynczych sprzedażach.
    const span = Math.max(1, now - from);
    const binsN = Math.min(12, Math.max(1, inPeriod.length));
    const bins: { t: number; v: number }[] = [];
    for (let i = 0; i < binsN; i++) {
      const a = from + (span * i) / binsN;
      const b = from + (span * (i + 1)) / binsN;
      const vals = inPeriod.filter((s) => s.t >= a && (i === binsN - 1 ? s.t <= b : s.t < b)).map((s) => s.price);
      const m = median(vals);
      if (m != null) bins.push({ t: (a + b) / 2, v: m });
    }
    return { inPeriod, med, prevMed, bins, from, span };
  }, [q.data, p, now]);

  const { inPeriod, med, prevMed, bins, from, span } = view;
  const max = Math.max(1, ...bins.map((b) => b.v)) * 1.15;
  const x = (t: number) => 20 + ((t - from) / span) * (W - 40);
  const y = (v: number) => H - 20 - (v / max) * (H - 40);
  const line = bins.map((b, i) => `${i ? 'L' : 'M'}${x(b.t).toFixed(1)},${y(b.v).toFixed(1)}`).join(' ');
  const area = bins.length > 1 ? `${line} L${x(bins[bins.length - 1].t).toFixed(1)},${H - 20} L${x(bins[0].t).toFixed(1)},${H - 20} Z` : '';
  const delta = med != null && prevMed != null && prevMed > 0 ? Math.round(((med - prevMed) / prevMed) * 100) : null;
  const prices = inPeriod.map((s) => s.price);

  return (
    <Panel title="Cena">
      <View style={[st.tabs, { borderBottomColor: c.line }]}>
        {PERIODS.map((x2) => {
          const on = x2.key === period;
          return (
            <Pressable key={x2.key} onPress={() => setPeriod(x2.key)} style={[st.tab, { borderBottomColor: on ? c.content : 'transparent' }]}>
              <Txt size={15} color={on ? c.content : c.muted}>{x2.label}</Txt>
            </Pressable>
          );
        })}
      </View>
      {q.error ? (
        <Txt size={15} color={c.alert}>{describeError(q.error)}</Txt>
      ) : !q.data ? (
        <Txt size={15} color={c.muted}>…</Txt>
      ) : med == null ? (
        <Txt size={15} color={c.muted}>Brak sprzedaży w tym okresie.</Txt>
      ) : (
        <>
          <View style={st.hero}>
            <Txt bold size={48} style={{ lineHeight: 52 }}>{formatPrice(med)}</Txt>
            {delta != null ? <Txt bold size={15} color={delta > 0 ? c.accent : c.good}>{`${delta > 0 ? '▲' : delta < 0 ? '▼' : ''} ${Math.abs(delta)}%`}</Txt> : null}
            <Txt size={15} color={c.muted}>{`mediana · ${p.label}`}</Txt>
          </View>
          <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={`pf-${kind}-${id}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={c.content} stopOpacity={0.3} />
                <Stop offset="1" stopColor={c.content} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Line x1={20} x2={W - 20} y1={H - 20} y2={H - 20} stroke={c.line2} strokeWidth={1} />
            <Line x1={20} x2={W - 20} y1={y(med)} y2={y(med)} stroke={c.contentLine} strokeWidth={1} strokeDasharray="4 6" />
            {area ? <Path d={area} fill={`url(#pf-${kind}-${id})`} /> : null}
            {bins.length > 1 ? <Path d={line} fill="none" stroke={c.content} strokeWidth={2} /> : null}
            {bins.map((b) => (
              <Circle key={b.t} cx={x(b.t)} cy={y(b.v)} r={4} fill={c.content} />
            ))}
          </Svg>
          <View style={st.foot}>
            <Txt size={14} color={c.muted}>{`${inPeriod.length} ${inPeriod.length === 1 ? 'sprzedaż' : 'sprzedaży'} · od ${formatPrice(Math.min(...prices))} do ${formatPrice(Math.max(...prices))}`}</Txt>
            <Txt size={14} color={c.muted}>{`${formatDate(new Date(from).toISOString())} – dziś`}</Txt>
          </View>
        </>
      )}
    </Panel>
  );
}

export function ChartPanels({ kind, id }: { kind: ItemKind; id: number }) {
  return (
    <View style={st.charts}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AvailabilityPanel kind={kind} id={id} />
      </View>
      <View style={{ flex: 1.25, minWidth: 0 }}>
        <PricePanel kind={kind} id={id} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  charts: { flexDirection: 'row', gap: 18, marginBottom: 26, alignItems: 'stretch' },
  panel: { flex: 1, padding: 22, gap: 14, borderWidth: 1 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  radius: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', zIndex: 10 },
  steps: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  step: { paddingVertical: 6, paddingHorizontal: 9, borderWidth: 1 },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' },
  stack: { flexDirection: 'row' },
  labels: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  label: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sw: { width: 9, height: 9, borderRadius: 5 },
  near: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1 },
  tabs: { flexDirection: 'row', gap: 18, borderBottomWidth: 1 },
  tab: { paddingVertical: 6, borderBottomWidth: 2, marginBottom: -1 },
  foot: { flexDirection: 'row', justifyContent: 'space-between' },
});
