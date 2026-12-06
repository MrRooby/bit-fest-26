/**
 * Oznaczanie ogłoszenia jako sprzedane (sell, z ceną) albo oddane (give, cena 0)
 * (GUI.md ekran 18, `POST /api/listings/{id}/sold`). Parametr trasy: `id`.
 */
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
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

import { useListing, useMarkSold } from '@/features/market/api';
import { BuyerPicker } from '@/features/market/components/BuyerPicker';
import { ErrorCard, Loading } from '@/features/market/components/QueryState';
import {
  buildSoldPayload,
  canMarkSold,
  idParam,
  listingPriceLabel,
  medianLabel,
  numberToField,
  soldActionLabel,
} from '@/features/market/logic';
import type { ListingDetail } from '@/features/market/types';
import { useWideLayout } from '@/navigation/useWideLayout';

function SoldForm({ listing }: { listing: ListingDetail }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const markSold = useMarkSold();
  const [price, setPrice] = useState(numberToField(listing.price));
  const [buyer, setBuyer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isGive = listing.type === 'give';

  async function submit() {
    const result = buildSoldPayload(listing.type, price, buyer);
    if (result.error !== null) {
      setError(result.error);
      return;
    }
    setError(null);
    try {
      await markSold.mutateAsync({ id: listing.id, ...result.payload });
      toast.show(
        isGive
          ? 'Ogłoszenie oznaczone jako oddane. Ty i odbierający dostajecie punkty.'
          : 'Ogłoszenie oznaczone jako sprzedane. Ty i kupujący dostajecie punkty.',
      );
      router.back();
    } catch (e) {
      setError(describeError(e));
    }
  }

  return (
    <>
      <Card>
        <AppText raw bold>
          {listing.title}
        </AppText>
        <AppText variant="meta">
          {`Cena w ogłoszeniu: ${listingPriceLabel(listing)}`}
          {listing.item ? ` · mediana przedmiotu: ${medianLabel(listing.medians)}` : ''}
        </AppText>
      </Card>

      {isGive ? (
        <AppText variant="p">Oddanie za darmo: ogłoszenie zamknie się z ceną 0 zł.</AppText>
      ) : (
        <Field
          label="Cena faktycznej sprzedaży (zł)"
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="np. 25"
        />
      )}

      <BuyerPicker
        listingId={listing.id}
        label={isGive ? 'Kto odebrał' : 'Kupujący'}
        value={buyer}
        onChange={setBuyer}
      />

      {error ? (
        <AppText variant="p" color={colors.red}>
          {error}
        </AppText>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={soldActionLabel(listing.type)}
          onPress={() => void submit()}
          loading={markSold.isPending}
          style={styles.flex}
        />
      </View>
    </>
  );
}

function PhoneListingSoldScreen() {
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ id: string }>();
  const id = idParam(params.id);
  const listing = useListing(id);

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Oznacz jako sprzedane" />
        <OfflineNotice />
      </Screen>
    );
  }

  let content;
  if (id == null) {
    content = <AppText variant="p">Nie znaleziono ogłoszenia.</AppText>;
  } else if (listing.isPending) {
    content = <Loading />;
  } else if (listing.isError) {
    content = <ErrorCard error={listing.error} onRetry={() => void listing.refetch()} />;
  } else if (listing.data.seller.username !== settings.username) {
    content = (
      <Card notice>
        <AppText variant="p">Tylko autor może oznaczyć ogłoszenie jako sprzedane.</AppText>
      </Card>
    );
  } else if (!canMarkSold(listing.data)) {
    content = (
      <Card notice>
        <AppText variant="p">
          Tego ogłoszenia nie można oznaczyć: działa to tylko dla aktywnych ogłoszeń „sprzedam” i „oddam”.
        </AppText>
      </Card>
    );
  } else {
    content = <SoldForm listing={listing.data} />;
  }

  const title = listing.data ? soldActionLabel(listing.data.type) : 'Oznacz jako sprzedane';
  return (
    <Screen>
      <Heading title={title} />
      {content}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  flex: { flex: 1 },
});

export default function ListingSoldScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const wide = useWideLayout();
  return wide ? <Redirect href={`/listing/${params.id}`} /> : <PhoneListingSoldScreen />;
}
