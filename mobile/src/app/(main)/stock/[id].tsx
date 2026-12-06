/** Pozycja zapasu z projektu (`stockDetail()`): karta „Ilość · Widoczność”, usterki egzemplarza, „Dodaj ogłoszenie”. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import {
  useAddFault,
  useComponentNames,
  useDeleteFault,
  useDeviceDetail,
  useInventoryItem,
} from '@/features/stock/api';
import { ItemPicker } from '@/features/stock/ItemPicker';
import { itemTitle, pickedFromComponent, sellParams } from '@/features/stock/logic';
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
import { DeskInventoryItem } from '@/desk/screens/InventoryItem';
import { useWideLayout } from '@/navigation/useWideLayout';

/** Karta ilości pozycji zapasu. */
function InfoCard({ item }: { item: InventoryItem }) {
  return (
    <Card>
      <AppText variant="p" style={styles.flat}>
        {`Ilość: ${item.quantity}`}
      </AppText>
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
  const [formOpen, setFormOpen] = useState(false);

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
          setFormOpen(false);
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

      {/* `#fault-form`: 20 px od listy usterek (8 + 12 px marginesu etykiety pola). */}
      {item.faults.length > 0 || formOpen ? (
        <>
          <View style={styles.faultForm} />
          <Field
            label="Opis usterki / Komponent"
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
          <Button
            label="Dodaj usterkę"
            variant="secondary"
            small
            disabled={!description.trim()}
            loading={addFault.isPending}
            onPress={submit}
            style={styles.faultButton}
          />
        </>
      ) : (
        <Button
          label="Zgłoś usterkę"
          variant="secondary"
          small
          onPress={() => setFormOpen(true)}
          style={styles.faultButton}
        />
      )}
    </>
  );
}

function PhoneStockItemScreen() {
  const router = useRouter();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const query = useInventoryItem(id);

  const item = query.data;

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Pozycja asortymentu" />
        <OfflineNotice />
      </Screen>
    );
  }

  if (!item) {
    return (
      <Screen>
        <Heading title="Pozycja asortymentu" />
        {query.isError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : <Loading />}
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading title={itemTitle(item)} raw />
      <InfoCard item={item} />
      {item.device ? <FaultsSection item={item} /> : null}

      <View style={styles.actions}>
        <Button
          label="Wystaw ogłoszenie"
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: '/listing/edit',
              params: sellParams(item),
            })
          }
          style={styles.flex}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flat: { marginTop: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  flex: { flex: 1 },
  faultForm: { height: 8 },
  faultButton: { alignSelf: 'flex-start', marginTop: 12 },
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
});

export default function StockItemScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const wide = useWideLayout();
  return wide ? <DeskInventoryItem id={Number(params.id)} /> : <PhoneStockItemScreen />;
}
