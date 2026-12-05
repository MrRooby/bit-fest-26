/**
 * Formularz ogłoszenia z projektu (`formPage()` dla `listing`): typ, przedmiot, tytuł, opis,
 * cena (tylko sprzedam) z podpowiedzią mediany, lokalizacja, usterki (przy dodawaniu) i zdjęcia.
 */
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useT } from '@/i18n/useT';
import { attachToItem, discardDraft } from '@/modules/camera';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useToast } from '@/ui/Toast';

import { useAddFaults, usePrices, useSaveListing } from '../api';
import {
  FORM_TYPES,
  LISTING_TYPE_LABELS,
  buildListingPayload,
  medianLabel,
  type ListingForm,
  type ListingFormErrors,
} from '../logic';
import type { ListingType } from '../types';
import { DraftPhotos } from './DraftPhotos';
import { ItemPicker } from './ItemPicker';
import { Select } from './Select';

const TYPE_OPTIONS = FORM_TYPES.map((value) => ({ value, label: LISTING_TYPE_LABELS[value] }));

type Props = {
  /** `null` = nowe ogłoszenie. */
  listingId: number | null;
  initial: ListingForm;
  initialFaults?: string[];
};

export function ListingFormView({ listingId, initial, initialFaults = [] }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const save = useSaveListing();
  const addFaults = useAddFaults();

  const [form, setForm] = useState<ListingForm>(initial);
  const [errors, setErrors] = useState<ListingFormErrors>({});
  const [faults, setFaults] = useState<string[]>(initialFaults);
  const [faultText, setFaultText] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftId] = useState(() => randomUUID());
  const saved = useRef(false);

  // Formularz zamknięty bez zapisu: zdjęcia szkicu do usunięcia.
  useEffect(
    () => () => {
      if (!saved.current) void discardDraft(draftId).catch(() => {});
    },
    [draftId],
  );

  const prices = usePrices(form.item?.kind ?? null, form.item?.id ?? null);
  const isNew = listingId == null;

  function set<K extends keyof ListingForm>(key: K, value: ListingForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function addFault() {
    const text = faultText.trim();
    if (!text) return;
    setFaults((list) => [...list, text]);
    setFaultText('');
  }

  async function submit() {
    setSubmitError(null);
    const result = buildListingPayload(form);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    try {
      const listing = await save.mutateAsync({ id: listingId, payload: result.payload });
      saved.current = true;
      await attachToItem(draftId, 'listing', listing.id).catch(() => {});
      if (isNew) {
        try {
          await addFaults(listing.id, faults);
          toast.show('Dodano ogłoszenie.');
        } catch (error) {
          toast.show(`Dodano ogłoszenie, ale nie zapisano usterek: ${describeError(error)}`);
        }
        router.replace({ pathname: '/listing/[id]', params: { id: String(listing.id) } });
      } else {
        toast.show('Zapisano zmiany.');
        router.back();
      }
    } catch (error) {
      setSubmitError(describeError(error));
    }
  }

  const priceHint = form.item
    ? `Mediana ceny wybranego przedmiotu: ${prices.isPending ? '…' : medianLabel(prices.data?.medians)}.`
    : 'Wybierz przedmiot z katalogu, aby zobaczyć medianę jego ceny.';

  return (
    <View>
      <Select<ListingType> label="Typ" options={TYPE_OPTIONS} value={form.type} onChange={(v) => set('type', v)} />
      <ItemPicker value={form.item} onChange={(item) => set('item', item)} />
      <Field
        label="Tytuł"
        value={form.title}
        onChangeText={(v) => set('title', v)}
        error={errors.title ? t(errors.title) : null}
        maxLength={255}
      />
      <Field label="Opis" value={form.description} onChangeText={(v) => set('description', v)} multiline />
      {form.type === 'sell' ? (
        <>
          <Field
            label="Cena (zł)"
            value={form.price}
            onChangeText={(v) => set('price', v)}
            keyboardType="decimal-pad"
            placeholder="np. 25"
            error={errors.price ? t(errors.price) : null}
          />
          <AppText variant="meta">{priceHint}</AppText>
        </>
      ) : null}

      <View style={styles.grid2}>
        <View style={styles.flex}>
          <Field
            label="Szerokość geogr."
            value={form.latitude}
            onChangeText={(v) => set('latitude', v)}
            keyboardType="numbers-and-punctuation"
            placeholder="np. 50,2649"
            error={errors.latitude ? t(errors.latitude) : null}
          />
        </View>
        <View style={styles.flex}>
          <Field
            label="Długość geogr."
            value={form.longitude}
            onChangeText={(v) => set('longitude', v)}
            keyboardType="numbers-and-punctuation"
            placeholder="np. 19,0238"
            error={errors.longitude ? t(errors.longitude) : null}
          />
        </View>
      </View>
      <AppText variant="meta">Lokalizacja jest opcjonalna. Lokalizację można wpisać ręcznie.</AppText>

      {isNew ? (
        <View>
          <AppText variant="label">Usterki</AppText>
          {faults.map((fault, index) => (
            <View key={`${index}-${fault}`} style={[styles.listline, { borderBottomColor: colors.line }]}>
              <AppText raw style={styles.lineText}>
                {fault}
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Usuń usterkę')}
                hitSlop={8}
                onPress={() => setFaults((list) => list.filter((_, i) => i !== index))}
              >
                <X size={16} color={colors.red} />
              </Pressable>
            </View>
          ))}
          <View style={styles.faultRow}>
            <View style={styles.flex}>
              <Field value={faultText} onChangeText={setFaultText} placeholder="np. uszkodzone GPU" onSubmitEditing={addFault} />
            </View>
            <Button label="Dodaj" variant="secondary" onPress={addFault} disabled={!faultText.trim()} />
          </View>
        </View>
      ) : null}

      <DraftPhotos draftId={draftId} />

      {submitError ? (
        <AppText variant="p" color={colors.red}>
          {submitError}
        </AppText>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={isNew ? 'Dodaj wpis' : 'Zapisz zmiany'}
          onPress={() => void submit()}
          loading={save.isPending}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid2: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  listline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  lineText: { flex: 1, fontSize: 11 },
  faultRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
});
