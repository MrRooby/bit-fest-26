/** Dodawanie pozycji zapasu: wybór komponentu albo urządzenia z katalogu, ilość, widoczność. */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useCreateItem } from '@/features/stock/api';
import { ItemPicker } from '@/features/stock/ItemPicker';
import { createBody, parseQuantity } from '@/features/stock/logic';
import { PublicToggle } from '@/features/stock/PublicToggle';
import { QuantityInput } from '@/features/stock/QuantityInput';
import type { ItemKind, PickedItem } from '@/features/stock/types';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chips } from '@/ui/Chip';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';
import { DeskInventoryAdd } from '@/desk/screens/InventoryAdd';
import { useWideLayout } from '@/navigation/useWideLayout';

const KINDS = [
  { value: 'component', label: 'Komponent' },
  { value: 'device', label: 'Urządzenie' },
] as const;

function PhoneStockAddScreen() {
  const router = useRouter();
  const toast = useToast();
  const { settings } = useSettings();
  const create = useCreateItem();
  const [kind, setKind] = useState<ItemKind>('component');
  const [picked, setPicked] = useState<PickedItem | null>(null);
  const [quantityText, setQuantityText] = useState('1');
  // Domyślnie jak w backendzie (`is_public = true`).
  const [isPublic, setIsPublic] = useState(true);
  const quantity = parseQuantity(quantityText);

  function changeKind(next: ItemKind) {
    setKind(next);
    setPicked(null);
  }

  function submit() {
    if (!picked || quantity === null) return;
    create.mutate(createBody(picked, quantity, isPublic), {
      onSuccess: (item) => {
        toast.show('Pozycja dodana do asortymentu.');
        router.replace(`/stock/${item.id}`);
      },
      onError: (error) => toast.show(describeError(error)),
    });
  }

  return (
    <Screen>
      <Heading title="Wybierz pozycję" description="Komponent luzem albo całe urządzenie z katalogu." />
      {settings.offline ? (
        <OfflineNotice />
      ) : (
        <>
          <Chips options={KINDS} value={kind} onChange={changeKind} />
          {picked ? (
            <Card highlighted>
              <AppText variant="label" style={styles.noTop}>
                {picked.kind === 'component' ? 'Wybrany komponent' : 'Wybrane urządzenie'}
              </AppText>
              <AppText variant="title" raw>
                {picked.title}
              </AppText>
              {picked.meta ? (
                <AppText variant="meta" raw>
                  {picked.meta}
                </AppText>
              ) : null}
              <View style={styles.actions}>
                <Button label="Zmień" variant="muted" onPress={() => setPicked(null)} style={styles.flex} />
              </View>
            </Card>
          ) : (
            <ItemPicker key={kind} kind={kind} selected={picked} onPick={setPicked} />
          )}

          <QuantityInput value={quantityText} onChange={setQuantityText} />
          <View style={styles.toggle}>
            <PublicToggle value={isPublic} onChange={setIsPublic} />
          </View>
          <View style={styles.actions}>
            <Button
              label="Dodaj do asortymentu"
              disabled={!picked || quantity === null}
              loading={create.isPending}
              onPress={submit}
              style={styles.flex}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  noTop: { marginTop: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  flex: { flex: 1 },
  toggle: { marginTop: 12 },
});

export default function StockAddScreen() {
  return useWideLayout() ? <DeskInventoryAdd /> : <PhoneStockAddScreen />;
}
