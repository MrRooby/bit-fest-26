/** Wspólne części okien urządzenia i komponentu: linki do dokumentacji, akcje, „Na markecie”. */
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useItemListings, useVote } from '@/features/catalog/api';
import type { DocLink } from '@/features/catalog/types';
import { useCreateItem } from '@/features/stock/api';
import { useSettings } from '@/settings/SettingsProvider';

import { useDesk } from '../theme/useDesk';
import { Btn, Empty, Icon, SectionTitle, Txt } from './kit';
import { ListingMini } from './listing';

function host(url: string): string {
  const m = /^https?:\/\/([^/]+)/i.exec(url);
  return m ? m[1].replace(/^www\./, '') : url;
}

export function DocLinks({ docs }: { docs: DocLink[] }) {
  const c = useDesk();
  if (!docs.length) return <Empty text="Brak dokumentacji." />;
  return (
    <View style={{ gap: 8 }}>
      {docs.map((d) => {
        const alt = d.source === 'alldatasheet';
        return (
          <Pressable
            key={d.url}
            onPress={() => Linking.openURL(d.url)}
            style={({ hovered }: { hovered?: boolean }) => [st.doc, { borderColor: alt ? c.line2 : c.contentLine, backgroundColor: alt ? 'transparent' : hovered ? c.contentLine : c.contentSoft }]}>
            <Icon name="catalog" size={24} color={alt ? c.muted : c.content} />
            <View style={{ flex: 1 }}>
              <Txt bold size={16}>{alt ? 'AllDatasheet' : 'Dokumentacja producenta'}</Txt>
              <Txt size={14} color={c.muted}>{alt ? 'podgląd zapasowy' : host(d.url)}</Txt>
            </View>
            <Icon name="arrow" size={20} color={alt ? c.muted : c.content} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function ItemActions({ kind, id }: { kind: 'component' | 'device'; id: number }) {
  const c = useDesk();
  const { settings } = useSettings();
  const add = useCreateItem();
  const vote = useVote();
  const [done, setDone] = useState<string | null>(null);
  const err = add.error ?? vote.error;
  return (
    <View style={{ gap: 8 }}>
      <View style={st.actions}>
        <Btn
          label="Mam to"
          icon="plus"
          disabled={!settings.username}
          busy={add.isPending}
          onPress={() =>
            add.mutate({ [kind === 'device' ? 'device_id' : 'component_id']: id, quantity: 1, is_public: true }, { onSuccess: () => setDone('Dodane do zapasu.') })
          }
          style={{ flex: 1 }}
        />
        <Btn label="Wystaw" icon="tag" ghost href={`/listing/edit?${kind === 'device' ? 'device_id' : 'component_id'}=${id}`} style={{ flex: 1 }} />
        <Btn
          label="Potwierdzam"
          icon="check"
          ghost
          disabled={!settings.username}
          busy={vote.isPending}
          onPress={() => vote.mutate({ item_type: kind, item_id: id }, { onSuccess: () => setDone('Głos zapisany.') })}
          style={{ flex: 1 }}
        />
      </View>
      {err ? <Txt size={14} color={c.alert}>{describeError(err)}</Txt> : done ? <Txt size={14} color={c.good}>{done}</Txt> : null}
    </View>
  );
}

export function OnMarket({ kind, id }: { kind: 'component' | 'device'; id: number }) {
  const q = useItemListings(kind, id);
  const items = q.data ?? [];
  return (
    <View>
      <SectionTitle title="Na markecie" />
      {items.length ? items.map((l) => <ListingMini key={l.id} listing={l} />) : <Empty text="Brak w markecie." />}
      <Btn ghost icon="tag" label="Wystaw swój egzemplarz" href={`/listing/edit?${kind === 'device' ? 'device_id' : 'component_id'}=${id}`} style={{ marginTop: 8 }} />
    </View>
  );
}

const st = StyleSheet.create({
  doc: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderWidth: 1 },
  actions: { flexDirection: 'row', gap: 10 },
});
