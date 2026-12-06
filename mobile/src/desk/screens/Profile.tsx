/**
 * Profil na PC (mój i cudzy): poziom i postęp, pozycja w rankingu, liczniki, ogłoszenia, instrukcje,
 * u mnie historia punktów i konto, u innych publiczny zapas. Obok mini-ranking.
 */
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { useInstruction, useInstructionList } from '@/features/catalog/api';
import { deviceTitle, sameUser } from '@/features/catalog/logic';
import { useCatalogItem, useListing } from '@/features/market/api';
import { useLeaderboard, usePointHistory, usePublicInventory, usePublicProfile, type PointEvent } from '@/features/profile/api';
import type { InventoryItem } from '@/features/stock/types';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { CraftGrid } from '../ui/craft';
import { formatDate } from '../ui/format';
import type { IconName } from '../ui/icons';
import { Avatar, Btn, Crumbs, Empty, Icon, Meter, QueryGate, SectionTitle, Stats, Tag, Txt } from '../ui/kit';
import { ListingMini } from '../ui/listing';
import { useAllPages } from '../ui/pages';
import { Photo } from '../ui/Photo';

const LEVEL_STEP = 100;

const ACTION_LABEL: Record<string, string> = {
  instruction_added: 'Instrukcja',
  component_added: 'Nowy komponent',
  device_added: 'Nowe urządzenie',
  doc_added: 'Dokumentacja',
  forum_post_added: 'Post na forum',
  listing_added: 'Ogłoszenie',
  item_sold: 'Sprzedaż',
  item_bought: 'Kupno',
};

function RefLink({ label, href }: { label: string; href: Href }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push(href)}>
      {({ hovered }: { hovered?: boolean }) => (
        <Txt size={16} color={hovered ? c.content : c.text} style={{ textDecorationLine: 'underline' }} numberOfLines={1}>{label}</Txt>
      )}
    </Pressable>
  );
}

function ListingRef({ id }: { id: number }) {
  const c = useDesk();
  const l = useListing(id);
  if (l.data) return <RefLink label={l.data.is_active ? l.data.title : `${l.data.title} (zamknięte)`} href={`/listing/${id}`} />;
  return l.isError ? <Txt size={16} color={c.muted}>{`ogłoszenie #${id}`}</Txt> : null;
}

function InstructionRef({ id }: { id: number }) {
  const i = useInstruction(id);
  return i.data ? <RefLink label={i.data.title} href={`/instruction/${id}`} /> : null;
}

function CatalogRef({ kind, id }: { kind: 'component' | 'device'; id: number }) {
  const item = useCatalogItem(kind, id);
  return item.data ? <RefLink label={item.data.name} href={`/${kind}/${id}`} /> : null;
}

function PointRef({ e }: { e: PointEvent }) {
  if (e.ref_id == null) return null;
  if (e.action === 'instruction_added') return <InstructionRef id={e.ref_id} />;
  if (e.action === 'device_added') return <CatalogRef kind="device" id={e.ref_id} />;
  if (e.action === 'component_added') return <CatalogRef kind="component" id={e.ref_id} />;
  if (e.action === 'listing_added' || e.action === 'item_sold' || e.action === 'item_bought') return <ListingRef id={e.ref_id} />;
  return null;
}

function OwnListing({ id }: { id: number }) {
  const l = useListing(id);
  return l.data ? <ListingMini listing={l.data} /> : null;
}

function InvTile({ item }: { item: InventoryItem }) {
  const c = useDesk();
  const router = useRouter();
  const kind = item.device ? 'device' : 'component';
  const id = item.device?.id ?? item.component?.id ?? null;
  const name = item.device ? deviceTitle(item.device) : item.component?.name ?? item.component?.part_number ?? '';
  return (
    <Pressable
      onPress={() => id != null && router.push(`/${kind}/${id}`)}
      style={({ hovered }: { hovered?: boolean }) => [st.tile, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <Photo type={kind} id={id} icon={item.device ? 'device' : 'chip'} style={st.tilePh} iconSize={30} />
      <View style={{ padding: 12, gap: 4 }}>
        <Txt bold size={15} numberOfLines={2}>{name}</Txt>
        <Txt size={13} color={c.muted}>{`${item.quantity} szt.`}</Txt>
      </View>
    </Pressable>
  );
}

function PublicStock({ username }: { username: string }) {
  const c = useDesk();
  const inv = usePublicInventory(username);
  useAllPages(inv);
  const items = inv.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <QueryGate loading={inv.isLoading} error={inv.error}>
      {items.length ? (
        <View style={st.tiles}>{items.map((i) => <InvTile key={i.id} item={i} />)}</View>
      ) : (
        <Txt size={15} color={c.muted}>Brak publicznego zapasu.</Txt>
      )}
    </QueryGate>
  );
}

function PointHistory({ events }: { events: PointEvent[] }) {
  const c = useDesk();
  if (!events.length) return <Empty text="Brak punktów." />;
  return (
    <View>
      {events.map((e) => (
        <View key={e.id} style={[st.hRow, { borderBottomColor: c.line }]}>
          <View style={{ width: 190 }}>
            <Tag label={ACTION_LABEL[e.action] ?? e.action} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <PointRef e={e} />
          </View>
          <Txt size={16} color={c.muted} style={{ width: 150 }}>{formatDate(e.created_at)}</Txt>
          <Txt bold size={18} color={c.good} style={{ width: 70, textAlign: 'right' }}>{`${e.points >= 0 ? '+' : ''}${e.points}`}</Txt>
        </View>
      ))}
    </View>
  );
}

function AccountLink({ icon, title, note, href }: { icon: IconName; title: string; note: string; href: Href }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(href)}
      style={({ hovered }: { hovered?: boolean }) => [st.doc, { borderColor: c.contentLine, backgroundColor: hovered ? c.contentLine : c.contentSoft }]}>
      <Icon name={icon} size={24} color={c.content} />
      <View style={{ flex: 1 }}>
        <Txt bold size={16}>{title}</Txt>
        <Txt size={14} color={c.muted} numberOfLines={1}>{note}</Txt>
      </View>
      <Icon name="arrow" size={20} color={c.content} />
    </Pressable>
  );
}

export function DeskProfile({ username }: { username: string | null }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const mine = sameUser(username, settings.username);
  const [showHistory, setShowHistory] = useState(false);
  const profile = usePublicProfile(username);
  const board = useLeaderboard();
  useAllPages(board);
  const history = usePointHistory();
  useAllPages({ ...history, hasNextPage: mine && history.hasNextPage });
  const instr = useInstructionList('', !!username);
  useAllPages(instr);

  const ranking = useMemo(() => board.data?.pages.flatMap((p) => p.items) ?? [], [board.data]);
  const events = mine ? history.data?.pages.flatMap((p) => p.items) ?? [] : [];
  const instrIds = (instr.data?.pages.flatMap((p) => p.items) ?? []).filter((i) => sameUser(i.author.username, username)).map((i) => i.id);

  if (!username) {
    return (
      <DeskPage>
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      </DeskPage>
    );
  }

  if (profile.error instanceof ApiError && profile.error.status === 404) {
    return (
      <DeskPage>
        <Crumbs items={[{ label: 'Profil' }, { label: username }]} />
        <Empty text="Nie ma takiego użytkownika." />
      </DeskPage>
    );
  }

  const p = profile.data;
  const pos = ranking.find((r) => sameUser(r.username, username))?.position;
  const sold = events.filter((e) => e.action === 'item_sold').length;

  return (
    <DeskPage>
      <Crumbs items={[{ label: 'Profil' }, { label: p?.username ?? username }]} />
      <QueryGate loading={profile.isLoading} error={profile.error}>
        {p ? (
          <>
            <View style={[st.hero, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
              <View style={[st.ring, { backgroundColor: c.contentSoft }]}>
                <Avatar name={p.username} size={96} />
              </View>
              <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                <Txt caps size={12} color={c.content}>{`konto od ${formatDate(p.created_at)}`}</Txt>
                <Txt bold size={36} numberOfLines={1} style={{ lineHeight: 44 }}>{p.username}</Txt>
                <View style={st.level}>
                  <Txt bold size={17} color={c.accent}>{`Poziom ${p.level}`}</Txt>
                  <Txt size={15} color={c.muted}>{`${p.points} pkt`}</Txt>
                </View>
                <View style={{ maxWidth: 320, marginTop: 2 }}>
                  <Meter value={(p.points % LEVEL_STEP) / LEVEL_STEP} height={5} />
                </View>
              </View>
              <View style={[st.pos, { borderLeftColor: c.line }]}>
                <Txt caps size={12} color={c.muted}>w rankingu</Txt>
                <Txt bold size={44} color={c.accent} style={{ lineHeight: 50 }}>{pos != null ? `#${pos}` : '—'}</Txt>
                <Pressable onPress={() => router.push('/leaderboard')} style={st.posLink}>
                  <Txt size={14} color={c.content}>cały ranking</Txt>
                  <Icon name="arrow" size={15} color={c.content} />
                </Pressable>
              </View>
            </View>

            <Stats
              items={[
                { value: p.points, label: 'punktów' },
                { value: p.listings.length, label: 'aktywnych ogłoszeń' },
                { value: instrIds.length, label: 'instrukcji' },
                ...(mine ? [{ value: sold, label: 'sprzedanych' }] : []),
              ]}
            />

            <View style={st.cols}>
              <View style={{ flex: 1, minWidth: 0 }}>
                {mine ? (
                  <>
                    <SectionTitle
                      title="Historia punktów"
                      right={
                        <Btn
                          ghost
                          label={showHistory ? 'Ukryj historię punktów' : 'Pokaż historię punktów'}
                          onPress={() => setShowHistory((prev) => !prev)}
                        />
                      }
                    />
                    {showHistory ? (
                      <QueryGate loading={history.isLoading} error={history.error}>
                        <PointHistory events={events} />
                      </QueryGate>
                    ) : null}
                  </>
                ) : null}
                <SectionTitle title={mine ? 'Moje ogłoszenia' : 'Ogłoszenia'} style={mine ? { marginTop: 30 } : undefined} />
                {p.listings.length ? p.listings.map((l) => <OwnListing key={l.id} id={l.id} />) : <Empty text="Brak aktywnych ogłoszeń." />}
                <SectionTitle title={mine ? 'Moje instrukcje' : 'Instrukcje'} style={{ marginTop: 30 }} />
                {instrIds.length ? <CraftGrid ids={instrIds} /> : instr.isLoading ? null : <Empty text="Brak instrukcji." />}
                {mine ? null : (
                  <>
                    <SectionTitle title="Publiczny zapas" style={{ marginTop: 30 }} />
                    <PublicStock username={p.username} />
                  </>
                )}
              </View>

              <View style={st.side}>
                <SectionTitle title="Ranking" />
                <View style={[st.mini, { borderColor: c.line }]}>
                  {ranking.slice(0, 6).map((r, k) => {
                    const on = sameUser(r.username, username);
                    return (
                      <Pressable
                        key={r.username}
                        onPress={() => router.push(sameUser(r.username, settings.username) ? '/profile' : `/person/${encodeURIComponent(r.username)}`)}
                        style={({ hovered }: { hovered?: boolean }) => [
                          st.rankRow,
                          { backgroundColor: on ? c.contentSoft : hovered ? c.panel2 : c.panel, borderTopColor: c.line, borderTopWidth: k ? 1 : 0 },
                          on && { borderLeftWidth: 3, borderLeftColor: c.content },
                        ]}>
                        <Txt bold size={16} color={c.accent} style={{ width: 34 }}>{r.position}</Txt>
                        <Txt bold size={16} numberOfLines={1} style={{ flex: 1 }}>{r.username}</Txt>
                        <Txt size={16} color={c.muted}>{`${r.points} pkt`}</Txt>
                      </Pressable>
                    );
                  })}
                </View>
                {mine ? (
                  <>
                    <SectionTitle title="Konto" style={{ marginTop: 28 }} />
                    <View style={{ gap: 8 }}>
                      <AccountLink icon="server" title="Zmień serwer" note={settings.serverUrl ?? ''} href="/settings" />
                      <AccountLink icon="user" title="Zmień użytkownika" note={`teraz: ${p.username}`} href="/start" />
                    </View>
                  </>
                ) : null}
              </View>
            </View>
          </>
        ) : null}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 24, paddingVertical: 20, paddingHorizontal: 26, borderWidth: 1, marginBottom: 22 },
  ring: { padding: 5, borderRadius: 60 },
  level: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  pos: { width: 210, gap: 4, paddingLeft: 24, borderLeftWidth: 1 },
  posLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cols: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  side: { width: 380 },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1 },
  mini: { borderWidth: 1 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14 },
  doc: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderWidth: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: 200, borderWidth: 1 },
  tilePh: { height: 130 },
});
