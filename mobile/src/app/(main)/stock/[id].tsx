/** Pozycja zapasu z projektu (`stockDetail()`): ilość, widoczność, przedmiot, usterki egzemplarza, usuwanie. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Megaphone } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import {
  useAddFault,
  useComponentNames,
  useDeleteFault,
  useDeleteItem,
  useDeviceDetail,
  useInventoryItem,
  useUpdateItem,
} from '@/features/stock/api';
import { ItemPicker } from '@/features/stock/ItemPicker';
import { itemHref, itemTitle, parseQuantity, pickedFromComponent } from '@/features/stock/logic';
import { PublicToggle } from '@/features/stock/PublicToggle';
import { QuantityInput } from '@/features/stock/QuantityInput';
import { LoadError, Loading } from '@/features/stock/StateViews';
import type { InventoryItem, PickedItem } from '@/features/stock/types';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { useToast } from '@/ui/Toast';

/** Ilość i widoczność. Montowana z kluczem ilości, więc po odświeżeniu pole wraca do wartości z serwera. */
function QuantitySection({ item }: { item: InventoryItem }) {
  const toast = useToast();
  const update = useUpdateItem();
  const [draft, setDraft] = useState(String(item.quantity));
  const quantity = parseQuantity(draft);
  const changed = quantity !== null && quantity !== item.quantity;

  function save() {
    if (quantity === null) return;
    update.mutate(
      { id: item.id, patch: { quantity } },
      {
        onSuccess: () => toast.show('Zapisano ilość.'),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  function togglePublic(value: boolean) {
    update.mutate(
      { id: item.id, patch: { is_public: value } },
      {
        onSuccess: () => toast.show(value ? 'Pozycja jest publiczna.' : 'Pozycja jest prywatna.'),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  return (
    <Card>
      <AppText variant="p" style={styles.flat}>
        {`Ilość: ${item.quantity} · Widoczność: ${item.is_public ? 'publiczna' : 'prywatna'}`}
      </AppText>
      <QuantityInput value={draft} onChange={setDraft} />
      <View style={styles.actions}>
        <Button
          label="Zapisz ilość"
          variant="secondary"
          disabled={!changed}
          loading={update.isPending && update.variables?.patch.quantity !== undefined}
          onPress={save}
          style={styles.flex}
        />
      </View>
      <PublicToggle value={item.is_public} onChange={togglePublic} />
      <AppText variant="meta">Publiczną pozycję widzą inni w „Kto ma”.</AppText>
    </Card>
  );
}

function FaultsSection({ item }: { item: InventoryItem }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const addFault = useAddFault(item.id);
  const deleteFault = useDeleteFault();
  const device = useDeviceDetail(item.device?.id);
  const names = useComponentNames(item.faults.map((f) => f.component_id).filter((id): id is number => id !== null));
  const [description, setDescription] = useState('');
  const [component, setComponent] = useState<PickedItem | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const suggestions = device.data?.components.map(pickedFromComponent);

  function submit() {
    const text = description.trim();
    if (!text) return;
    addFault.mutate(
      { description: text, component_id: component?.id ?? null },
      {
        onSuccess: () => {
          setDescription('');
          setComponent(null);
          setPickerOpen(false);
          toast.show('Dodano usterkę.');
        },
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  function remove(faultId: number) {
    deleteFault.mutate(faultId, {
      onSuccess: () => toast.show('Usunięto usterkę.'),
      onError: (error) => toast.show(describeError(error)),
    });
  }

  return (
    <>
      <AppText variant="h2">Usterki egzemplarza</AppText>
      {item.faults.length === 0 ? <AppText variant="p">Brak zgłoszonych usterek.</AppText> : null}
      {item.faults.map((fault) => {
        const removing = deleteFault.isPending && deleteFault.variables === fault.id;
        return (
          <View key={fault.id} style={[styles.listline, { borderBottomColor: colors.line }]}>
            <View style={styles.flex}>
              <AppText raw style={styles.lineText}>
                {fault.description}
              </AppText>
              {fault.component_id !== null ? (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => router.push(`/component/${fault.component_id}`)}
                  hitSlop={4}
                >
                  <AppText raw variant="meta" color={colors.accent}>
                    {names.get(fault.component_id) ?? `#${fault.component_id}`}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" disabled={removing} hitSlop={8} onPress={() => remove(fault.id)}>
              <AppText bold color={colors.accent} style={[styles.lineText, removing && styles.dim]}>
                Usuń
              </AppText>
            </Pressable>
          </View>
        );
      })}

      <Field
        label="Opis usterki"
        value={description}
        onChangeText={setDescription}
        placeholder="np. uszkodzone GPU"
        maxLength={1000}
      />
      {item.device ? (
        <>
          <AppText variant="label">Komponent, którego dotyczy (opcjonalnie)</AppText>
          {component ? (
            <View style={[styles.listline, { borderBottomColor: colors.line }]}>
              <AppText raw style={[styles.lineText, styles.flex]}>
                {component.title}
              </AppText>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setComponent(null)}>
                <AppText bold color={colors.accent} style={styles.lineText}>
                  Wyczyść
                </AppText>
              </Pressable>
            </View>
          ) : pickerOpen ? (
            <ItemPicker
              kind="component"
              selected={component}
              suggestions={suggestions}
              label="Szukaj komponentu"
              onPick={(picked) => {
                setComponent(picked);
                setPickerOpen(false);
              }}
            />
          ) : (
            <Button label="Wskaż komponent" variant="muted" onPress={() => setPickerOpen(true)} />
          )}
        </>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="Dodaj usterkę"
          variant="secondary"
          disabled={!description.trim()}
          loading={addFault.isPending}
          onPress={submit}
          style={styles.flex}
        />
      </View>
    </>
  );
}

export default function StockItemScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const query = useInventoryItem(id);
  const deleteItem = useDeleteItem();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const item = query.data;

  function remove() {
    deleteItem.mutate(id, {
      onSuccess: () => {
        toast.show('Usunięto pozycję z zapasu.');
        if (router.canGoBack()) router.back();
        else router.replace('/stock');
      },
      onError: (error) => toast.show(describeError(error)),
    });
  }

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Pozycja zapasu" />
        <OfflineNotice />
      </Screen>
    );
  }

  if (!item) {
    return (
      <Screen>
        <Heading title="Pozycja zapasu" />
        {query.isError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : <Loading />}
      </Screen>
    );
  }

  const href = itemHref(item);
  return (
    <Screen>
      <Heading title={itemTitle(item)} raw />
      {href ? (
        <Card onPress={() => router.push(href)} accessibilityLabel={itemTitle(item)}>
          <AppText variant="label" style={styles.noTop}>
            {item.component ? 'Komponent z katalogu' : 'Urządzenie z katalogu'}
          </AppText>
          <AppText variant="title" raw>
            {itemTitle(item)}
            <AppText raw color={colors.muted} style={styles.arrow}>
              {' →'}
            </AppText>
          </AppText>
          {item.device ? (
            <AppText variant="meta">W „Co mogę zrobić” liczą się też komponenty tego urządzenia.</AppText>
          ) : null}
        </Card>
      ) : null}

      <QuantitySection key={`${item.id}-${item.quantity}`} item={item} />
      <FaultsSection item={item} />

      <Button
        label="Wystaw ogłoszenie"
        variant="secondary"
        icon={Megaphone}
        onPress={() =>
          router.push({
            pathname: '/listing/edit',
            params: {
              type: 'sell',
              title: itemTitle(item),
              ...(item.component
                ? { component_id: String(item.component.id) }
                : item.device
                  ? { device_id: String(item.device.id) }
                  : {}),
            },
          })
        }
        style={styles.sellButton}
      />

      <AppText variant="h2">Usuwanie</AppText>
      {confirmDelete ? (
        <Card notice>
          <AppText bold>Usunąć pozycję z zapasu?</AppText>
          <AppText variant="p">Usterki tego egzemplarza też zostaną usunięte.</AppText>
          <View style={styles.actions}>
            <Button label="Usuń" loading={deleteItem.isPending} onPress={remove} style={styles.flex} />
            <Button label="Anuluj" variant="muted" onPress={() => setConfirmDelete(false)} style={styles.flex} />
          </View>
        </Card>
      ) : (
        <Button label="Usuń z zapasu" variant="muted" onPress={() => setConfirmDelete(true)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flat: { marginTop: 0 },
  noTop: { marginTop: 0 },
  arrow: { fontSize: 11 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  flex: { flex: 1 },
  listline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  lineText: { fontSize: 11 },
  dim: { opacity: 0.55 },
  sellButton: { marginTop: 4 },
});
