/**
 * Okno instrukcji na PC: autor, licznik posiadanych części, potrzebne części (mam / brakuje),
 * treść Markdown, zdjęcia i „Kto ma brakujące” (ogłoszenia i osoby z publicznym zapasem).
 */
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { imageUri } from '@/api/images';
import { useInstruction, useInstructionMissing } from '@/features/catalog/api';
import { sameUser } from '@/features/catalog/logic';
import type { MissingComponent } from '@/features/catalog/types';
import { usePublicProfile } from '@/features/profile/api';
import { useSettings } from '@/settings/SettingsProvider';
import { RemoteImage } from '@/ui/RemoteImage';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { craftProgress, useOwnedComponents } from '../ui/craft';
import { formatDate } from '../ui/format';
import { Avatar, Btn, Crumbs, Empty, Icon, Meter, QueryGate, SectionTitle, Txt, UserCard } from '../ui/kit';
import { ListingMini } from '../ui/listing';
import { DeskMarkdown } from '../ui/markdown';

function WhoHas({ item }: { item: MissingComponent }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <View style={st.who}>
      <Txt caps size={13} color={c.muted}>{`${item.part_number} · brakuje ${item.missing}`}</Txt>
      {item.listings.map((l) => (
        <ListingMini
          key={l.id}
          listing={{
            id: l.id,
            type: l.type,
            title: l.title,
            price: l.price == null ? null : Number(l.price),
            // Mała karta pokazuje tylko nick sprzedającego.
            seller: { username: l.username, level: 0 },
            device_id: l.device?.id ?? null,
          }}
        />
      ))}
      {item.holders.length ? (
        item.holders.map((h) => (
          <Pressable
            key={`${h.username}-${h.device?.id ?? 0}`}
            onPress={() => router.push(`/person/${encodeURIComponent(h.username)}`)}
            style={({ hovered }: { hovered?: boolean }) => [st.holder, { borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
            <Avatar name={h.username} size={34} />
            <View style={{ flex: 1 }}>
              <Txt bold size={16}>{h.username}</Txt>
              {h.device ? <Txt size={13} color={c.muted}>{`w ${h.device.model.startsWith(h.device.manufacturer) ? h.device.model : `${h.device.manufacturer} ${h.device.model}`}`}</Txt> : null}
            </View>
            <Txt bold size={16} color={c.accent}>{`${h.quantity} szt.`}</Txt>
          </Pressable>
        ))
      ) : (
        <Empty text="Brak w zapasach." />
      )}
    </View>
  );
}

export function DeskInstruction({ id }: { id: number }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const q = useInstruction(id);
  const missing = useInstructionMissing(id);
  const owned = useOwnedComponents();
  const ins = q.data;
  const author = usePublicProfile(ins?.author.username ?? null);

  const lackById = new Map((missing.data?.missing ?? []).map((m) => [m.component_id, m]));
  const local = craftProgress(ins?.components ?? [], owned);
  const got = missing.data ? missing.data.owned_count : local.got;
  const need = missing.data ? missing.data.required_count : local.need;
  const full = need > 0 && got === need;
  const mine = !!ins && sameUser(ins.author.username, settings.username);

  return (
    <DeskPage>
      <QueryGate loading={q.isLoading} error={q.error}>
        {ins ? (
          <>
            <Crumbs items={[{ label: 'Crafting', href: '/crafting' }, { label: 'Instrukcje', href: '/crafting' }, { label: ins.title }]} />
            <View style={[st.hero, { borderColor: c.contentLine, backgroundColor: c.panel }]}>
              <View style={st.info}>
                <Txt caps size={14} color={c.content}>instrukcja</Txt>
                <Txt bold size={40} style={{ lineHeight: 48 }}>{ins.title}</Txt>
                <View style={{ alignSelf: 'flex-start' }}>
                  <UserCard username={ins.author.username} level={author.data?.level} points={author.data?.points} note={`dodano ${formatDate(ins.created_at)}`} />
                </View>
                {mine ? (
                  <View style={st.actions}>
                    <Btn icon="pencil" label="Edytuj" href={`/instruction/edit?id=${ins.id}`} style={{ width: 220 }} />
                  </View>
                ) : null}
              </View>
              <View style={[st.progress, { borderLeftColor: c.line }]}>
                <Txt caps size={13} color={c.muted}>z Twojego inventory</Txt>
                <Txt bold size={72} color={full ? c.good : c.content} style={{ lineHeight: 76 }}>
                  {got}
                  <Txt bold size={36} color={c.muted}>{`/${need}`}</Txt>
                </Txt>
                <Txt size={17}>{full ? 'masz wszystkie części' : `brakuje ${need - got} części`}</Txt>
                <Meter value={need ? got / need : 0} full={full} height={8} />
              </View>
            </View>

            <View style={st.cols}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <SectionTitle title="Potrzebne części" />
                {ins.components.length ? (
                  <View>
                    {ins.components.map((p, k) => {
                      const lack = lackById.get(p.component_id);
                      const n = owned.get(p.component_id) ?? 0;
                      const ok = missing.data ? !lack : n >= p.quantity;
                      const have = lack ? lack.owned : n;
                      return (
                        <Pressable
                          key={p.component_id}
                          onPress={() => router.push(`/component/${p.component_id}`)}
                          style={({ hovered }: { hovered?: boolean }) => [
                            st.part,
                            { borderColor: hovered ? c.contentLine : c.line, backgroundColor: hovered ? c.panel2 : c.panel, borderLeftColor: ok ? c.good : c.alert },
                            k > 0 && { borderTopWidth: 0 },
                          ]}>
                          <Txt bold size={17} color={c.accent} style={{ width: 200 }} numberOfLines={1}>{p.part_number}</Txt>
                          <Txt size={15} style={{ flex: 1 }} numberOfLines={1}>{p.name}</Txt>
                          <Txt bold size={16} color={c.accent}>{`${p.quantity}×`}</Txt>
                          <View style={st.state}>
                            <Icon name={ok ? 'check' : 'close'} size={16} color={ok ? c.good : c.alert} />
                            <Txt bold size={15} color={ok ? c.good : c.alert}>
                              {ok ? (have >= p.quantity ? `masz ${have}` : 'masz') : 'brakuje'}
                            </Txt>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Empty text="Brak części." />
                )}

                <SectionTitle title="Jak zrobić" style={{ marginTop: 30 }} />
                <DeskMarkdown source={ins.content} />

                {ins.images.length ? (
                  <>
                    <SectionTitle title="Zdjęcia" style={{ marginTop: 30 }} />
                    <View style={st.photos}>
                      {ins.images.map((img) => {
                        const uri = imageUri(settings.serverUrl, img);
                        return (
                          <View key={img.id} style={[st.photo, { borderColor: c.line, backgroundColor: c.panel2 }]}>
                            {uri ? <RemoteImage uri={uri} style={StyleSheet.absoluteFill} /> : null}
                            {img.author || img.license ? (
                              <View style={[st.credit, { backgroundColor: c.bg }]}>
                                <Txt size={12} color={c.muted}>{['fot.', img.author, img.license].filter(Boolean).join(' ')}</Txt>
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  </>
                ) : null}
              </View>

              <View style={st.side}>
                <SectionTitle title="Kto ma brakujące" />
                {!settings.username ? (
                  <Empty text="Brak użytkownika." />
                ) : missing.isLoading ? null : missing.error ? (
                  <Txt size={15} color={c.alert}>{missing.error instanceof Error ? missing.error.message : 'Coś poszło nie tak.'}</Txt>
                ) : missing.data?.missing.length ? (
                  missing.data.missing.map((m) => <WhoHas key={m.component_id} item={m} />)
                ) : (
                  <Empty text="Masz wszystko." />
                )}
              </View>
            </View>
          </>
        ) : null}
      </QueryGate>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: 'row', borderWidth: 1, marginBottom: 22 },
  info: { flex: 1, paddingVertical: 30, paddingHorizontal: 34, gap: 14 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  progress: { width: 380, borderLeftWidth: 1, paddingVertical: 30, paddingHorizontal: 34, justifyContent: 'center', gap: 10 },
  cols: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  side: { width: 380 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 13, paddingHorizontal: 16, borderWidth: 1, borderLeftWidth: 3 },
  state: { width: 150, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photo: { width: 320, height: 240, borderWidth: 1, overflow: 'hidden' },
  credit: { position: 'absolute', right: 0, bottom: 0, paddingVertical: 4, paddingHorizontal: 10, opacity: 0.9 },
  who: { gap: 8, marginBottom: 22 },
  holder: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1 },
});
