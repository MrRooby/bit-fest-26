/** Dodanie pozycji do zapasu na PC: przedmiot z katalogu, ilość i widoczność. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCreateItem } from '@/features/stock/api';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useDesk } from '../theme/useDesk';
import { ItemPicker, type PickedItem } from '../ui/ItemPicker';
import { Btn, Crumbs, Empty, Field, PageHead, Seg, Stepper, Txt } from '../ui/kit';

export function DeskInventoryAdd() {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const create = useCreateItem();
  const [item, setItem] = useState<PickedItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [isPublic, setIsPublic] = useState(true);

  const submit = () => {
    if (!item) return;
    create.mutate(
      { [item.kind === 'device' ? 'device_id' : 'component_id']: item.id, quantity, is_public: isPublic },
      { onSuccess: (created) => router.replace(`/stock/${created.id}`) },
    );
  };

  return (
    <DeskPage>
      <Crumbs items={[{ label: 'Inventory', href: '/stock' }, { label: 'Nowa pozycja' }]} />
      <PageHead title="Dodaj do zapasu" />
      {!settings.username ? (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          <Empty text="Brak użytkownika." />
          <Btn ghost icon="user" label="Wybierz użytkownika" href="/start" />
        </View>
      ) : (
        <View style={[st.panel, { borderColor: create.error ? c.alert : c.line, backgroundColor: c.panel }]}>
          <Field label="Przedmiot" style={{ zIndex: 10 }}>
            <ItemPicker value={item} onChange={setItem} />
          </Field>
          <View style={st.row}>
            <Field label="Ilość">
              <Stepper value={quantity} onChange={setQuantity} />
            </Field>
            <Field label="Widoczność">
              <Seg<'pub' | 'priv'>
                value={isPublic ? 'pub' : 'priv'}
                onChange={(k) => setIsPublic(k === 'pub')}
                options={[
                  { key: 'pub', icon: 'eye', label: 'publiczne' },
                  { key: 'priv', label: 'prywatne' },
                ]}
              />
            </Field>
          </View>
          {create.error ? <Txt size={15} color={c.alert}>{create.error.message}</Txt> : null}
          <View style={st.row}>
            <Btn big icon="plus" label="Dodaj do zapasu" disabled={!item} busy={create.isPending} onPress={submit} style={{ flex: 1 }} />
            <Btn big ghost label="Anuluj" onPress={() => (router.canGoBack() ? router.back() : router.replace('/stock'))} />
          </View>
        </View>
      )}
    </DeskPage>
  );
}

const st = StyleSheet.create({
  panel: { maxWidth: 820, padding: 28, gap: 22, borderWidth: 1 },
  row: { flexDirection: 'row', gap: 28, flexWrap: 'wrap', alignItems: 'flex-end' },
});
