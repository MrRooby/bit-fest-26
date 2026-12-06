/** Wyszukiwarka komponentu z katalogu do formularzy (części urządzenia, części instrukcji). */
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useComponentSearch } from '@/features/catalog/api';
import type { PickedComponent } from '@/features/catalog/logic';
import { useDebounced } from '@/features/catalog/useDebounced';

import { useDesk } from '../theme/useDesk';
import { Floating } from './Floating';
import { Icon, Input, Txt } from './kit';

export function PartSearch({ onPick }: { onPick: (p: PickedComponent) => void }) {
  const c = useDesk();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const close = useCallback(() => setOpen(false), []);
  const term = useDebounced(q);
  const hits = useComponentSearch(term, 10);
  const items = hits.data?.items ?? [];
  return (
    <View ref={anchor}>
      <Input
        value={q}
        onChangeText={(v) => {
          setQ(v);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="dodaj komponent z katalogu: oznaczenie, nazwa"
      />
      <Floating anchor={anchor} open={open && q.trim().length >= 2} onClose={close}>
        <View style={[st.list, { borderColor: c.contentLine, backgroundColor: c.bg }]}>
          <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
            {items.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => {
                  onPick({ component_id: x.id, part_number: x.part_number, name: x.name, quantity: 1 });
                  setQ('');
                  setOpen(false);
                }}
                style={({ hovered }: { hovered?: boolean }) => [st.opt, hovered && { backgroundColor: c.contentSoft }]}>
                <Icon name="chip" size={18} color={c.muted} />
                <Txt bold size={15} color={c.accent}>{x.part_number}</Txt>
                <Txt size={15} numberOfLines={1} style={{ flex: 1 }}>{x.name}</Txt>
              </Pressable>
            ))}
            {!items.length ? <Txt size={14} color={c.muted} style={{ padding: 12 }}>{hits.isFetching || term !== q ? '…' : 'Brak wyników.'}</Txt> : null}
          </ScrollView>
        </View>
      </Floating>
    </View>
  );
}

const st = StyleSheet.create({
  list: { borderWidth: 1 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12 },
});
