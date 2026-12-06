/** Rozmowy na PC (jak na OLX): lista rozmów przy ogłoszeniach i otwarta rozmowa obok. */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useConversations } from '@/features/community/api';
import { useListing } from '@/features/market/api';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { ChatBox } from '../ui/ChatBox';
import { formatDate } from '../ui/format';
import { Btn, Empty, PageHead, QueryGate, Txt, TypeTag } from '../ui/kit';
import { ListingMini } from '../ui/listing';
import { Photo } from '../ui/Photo';

function OpenListing({ id }: { id: number }) {
  const l = useListing(id);
  return l.data ? <ListingMini listing={l.data} /> : null;
}

function ConvThumb({ id }: { id: number }) {
  const l = useListing(id);
  const item = l.data?.item;
  return <Photo type="listing" id={id} fallback={item ? { type: item.item_type, id: item.id } : undefined} style={st.thumb} iconSize={26} />;
}

function ConvType({ id }: { id: number }) {
  const l = useListing(id);
  return l.data ? <TypeTag type={l.data.type} /> : null;
}

export function DeskConversations({ listingId, withUser }: { listingId?: number; withUser?: string }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const q = useConversations(!!settings.username);
  const items = q.data?.items ?? [];
  const open = items.find((x) => x.listing_id === listingId && (!withUser || x.with_username === withUser)) ?? (listingId == null ? items[0] : undefined);
  const openId = open?.listing_id ?? listingId ?? null;
  const openWith = open?.with_username ?? withUser ?? null;

  return (
    <DeskPage>
      <PageHead title="Rozmowy">
        <View style={{ flex: 1 }} />
        <Btn ghost icon="market" label="Market" href="/market" />
      </PageHead>
      {!settings.username ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      ) : (
        <QueryGate loading={q.isLoading} error={q.error}>
          <View style={st.cols}>
            <View style={[st.list, { borderColor: c.line }]}>
              {items.length === 0 ? (
                <Txt size={15} color={c.muted} style={{ padding: 16 }}>Brak rozmów.</Txt>
              ) : (
                items.map((x, i) => {
                  const on = x.listing_id === openId && x.with_username === openWith;
                  const last = x.last_message;
                  return (
                    <Pressable
                      key={`${x.listing_id}:${x.with_username}`}
                      onPress={() => router.setParams({ listing: String(x.listing_id), with: x.with_username })}
                      style={({ hovered }: { hovered?: boolean }) => [
                        st.conv,
                        { backgroundColor: on ? c.contentSoft : hovered ? c.panel2 : c.panel, borderTopColor: c.line, borderTopWidth: i ? 1 : 0 },
                        on && { borderLeftWidth: 4, borderLeftColor: c.content },
                      ]}>
                      <ConvThumb id={x.listing_id} />
                      <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                        <View style={st.convTop}>
                          <Txt bold size={18}>{x.with_username}</Txt>
                          <Txt size={13} color={c.dim}>{formatDate(last.created_at, true)}</Txt>
                        </View>
                        <View style={st.convTitle}>
                          <ConvType id={x.listing_id} />
                          <Txt size={14} color={c.muted} numberOfLines={1} style={{ flex: 1 }}>{x.listing_title}</Txt>
                        </View>
                        <Txt bold={x.unread > 0} size={15} color={x.unread > 0 ? c.text : c.muted} numberOfLines={1}>
                          {`${last.sender === settings.username ? 'Ty: ' : ''}${last.body}`}
                        </Txt>
                      </View>
                      {x.unread > 0 ? <View style={[st.dot, { backgroundColor: c.accent }]} /> : null}
                    </Pressable>
                  );
                })
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              {openId != null ? (
                <>
                  <OpenListing id={openId} />
                  <ChatBox listingId={openId} withUser={openWith} minHeight={360} />
                </>
              ) : null}
            </View>
          </View>
        </QueryGate>
      )}
    </DeskPage>
  );
}

const st = StyleSheet.create({
  cols: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  list: { width: 460, borderWidth: 1 },
  conv: { flexDirection: 'row', gap: 14, padding: 14 },
  thumb: { width: 76, height: 76 },
  convTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  convTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { position: 'absolute', right: 14, bottom: 16, width: 10, height: 10, borderRadius: 5 },
});
