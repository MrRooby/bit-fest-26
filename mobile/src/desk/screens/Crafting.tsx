/**
 * Crafting na PC: instrukcja najbliżej zrobienia z mojego zapasu, projekty z posiadanymi częściami
 * (od najwyższego udziału) i pozostałe. Wyszukiwarka po tytule i autorze.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useInstruction, useInstructionList } from '@/features/catalog/api';
import type { InstructionOut, InstructionSummary } from '@/features/catalog/types';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { CraftGrid, craftProgress, PartChips, useOwnedComponents } from '../ui/craft';
import { Btn, Empty, Icon, PageHead, QueryGate, SectionTitle, Txt } from '../ui/kit';
import { Photo } from '../ui/Photo';
import { SearchBar } from '../ui/SearchBar';

/** Dociąga wszystkie strony listy instrukcji. */
function useAllInstructions() {
  const q = useInstructionList('', true);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  return { items, loading: q.isLoading || hasNextPage, error: q.error };
}

/** Szczegóły jednej instrukcji (lista części) przekazywane do ekranu. */
function Probe({ id, onData }: { id: number; onData: (id: number, i: InstructionOut | null) => void }) {
  const q = useInstruction(id);
  useEffect(() => {
    if (q.data) onData(id, q.data);
    else if (q.isError) onData(id, null);
  }, [id, q.data, q.isError, onData]);
  return null;
}

function Feature({ ins, owned }: { ins: InstructionOut; owned: Map<number, number> }) {
  const c = useDesk();
  const { got, need } = craftProgress(ins.components, owned);
  return (
    <View testID="duck-craft-row" style={[st.feature, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
      <View testID="duck-craft-photo" style={[st.art, { borderRightColor: c.line, backgroundColor: c.bg }]}>
        <Photo type="instruction" id={ins.id} icon="chip" iconSize={150} style={StyleSheet.absoluteFill} />
      </View>
      <View style={st.info}>
        <Txt caps size={14} color={c.content}>Najbliżej zrobienia</Txt>
        <Txt bold size={30} style={{ lineHeight: 38 }}>{ins.title}</Txt>
        <View style={st.author}>
          <Icon name="user" size={15} color={c.muted} />
          <Txt size={15} color={c.muted}>{ins.author.username}</Txt>
        </View>
        <Txt caps size={13} color={c.muted}>Potrzebne części</Txt>
        <PartChips parts={ins.components} owned={owned} />
        <Txt size={14} color={c.muted}>{`${got}/${need} części w zapasie`}</Txt>
        <View style={st.open}>
          <Btn label="Otwórz instrukcję" href={`/instruction/${ins.id}`} />
        </View>
      </View>
    </View>
  );
}

export function DeskCrafting() {
  const [q, setQ] = useState('');
  const list = useAllInstructions();
  const owned = useOwnedComponents();
  const [details, setDetails] = useState<Map<number, InstructionOut | null>>(new Map());
  const onData = useCallback((id: number, i: InstructionOut | null) => {
    setDetails((m) => (m.has(id) && m.get(id) === i ? m : new Map(m).set(id, i)));
  }, []);

  const ready = !list.loading && list.items.every((i) => details.has(i.id));
  const pct = useCallback(
    (id: number) => {
      const d = details.get(id);
      if (!d) return 0;
      const { got, need } = craftProgress(d.components, owned);
      return need ? got / need : 0;
    },
    [details, owned],
  );
  const newer = (a: InstructionSummary, b: InstructionSummary) => b.created_at.localeCompare(a.created_at) || b.id - a.id;

  const feature = useMemo(() => {
    if (!ready) return null;
    const best = [...list.items].sort((a, b) => pct(b.id) - pct(a.id) || newer(a, b))[0];
    return best && pct(best.id) > 0 ? details.get(best.id) ?? null : null;
  }, [ready, list.items, pct, details]);

  const query = q.trim().toLowerCase();
  const shown = list.items.filter((i) => i.id !== feature?.id && (!query || `${i.title} ${i.author.username}`.toLowerCase().includes(query)));
  const mine = shown.filter((i) => pct(i.id) > 0).sort((a, b) => pct(b.id) - pct(a.id) || newer(a, b));
  const rest = shown.filter((i) => pct(i.id) === 0);

  return (
    <DeskPage>
      {list.items.map((i) => (
        <Probe key={i.id} id={i.id} onData={onData} />
      ))}
      <PageHead title="Crafting">
        <SearchBar value={q} onChange={setQ} placeholder="szukaj projektu albo autora" />
        <View style={{ flex: 1 }} />
        <Btn icon="plus" label="Dodaj instrukcję" href="/instruction/edit" />
      </PageHead>
      <QueryGate loading={!ready && !list.error} error={list.error}>
        {feature ? <Feature ins={feature} owned={owned} /> : null}
        <SectionTitle title="Z Twojego inventory" />
        {mine.length ? <CraftGrid ids={mine.map((i) => i.id)} /> : <View style={st.empty}><Empty text="Brak instrukcji." /></View>}
        <SectionTitle title="Pozostałe projekty" />
        {rest.length ? <CraftGrid ids={rest.map((i) => i.id)} /> : <Empty text="Brak instrukcji." />}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  feature: { flexDirection: 'row', borderWidth: 1, marginBottom: 34, minHeight: 300 },
  art: { flex: 1.1, borderRightWidth: 1, alignSelf: 'stretch', overflow: 'hidden' },
  info: { flex: 1, paddingVertical: 30, paddingHorizontal: 32, gap: 14 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  open: { marginTop: 'auto', flexDirection: 'row' },
  empty: { marginBottom: 30 },
});
