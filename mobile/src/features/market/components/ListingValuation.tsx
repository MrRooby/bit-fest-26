/**
 * „Automatyczna wycena AI Kaczki” w ogłoszeniu: przycisk rozwija listę komponentów (nazwa z lewej, cena z prawej).
 * Ogłoszenie z worka: lista z opisu („Wykryte komponenty: …” do „…spakowanych do worka.”).
 * Inne ogłoszenia: komponenty przedmiotu z katalogu z medianą ceny z `/api/prices/component/{id}`.
 */
import { useQueries } from '@tanstack/react-query';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useApi } from '@/api/useApi';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';

import { catalogKeys, useDevice } from '@/features/catalog/api';

import { medianLabel, type DuckValuation } from '../logic';
import type { ItemRef, PriceInfo } from '../types';

type Row = { id: number; name: string };

/** Pierwsza litera wielka, reszta bez zmian. */
export function capitalize(text: string): string {
  return text
    ? text.charAt(0).toLocaleUpperCase('pl-PL') + text.slice(1)
    : text;
}

function PriceRow({
  name,
  price,
  last,
}: {
  name: string;
  price: string;
  last: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.row,
        !last && { borderBottomWidth: 1, borderBottomColor: colors.line },
      ]}
    >
      <AppText raw style={styles.name} numberOfLines={2}>
        {capitalize(name)}
      </AppText>
      <AppText raw bold color={colors.accent} style={styles.price}>
        {price}
      </AppText>
    </View>
  );
}

function DuckList({ valuation }: { valuation: DuckValuation }) {
  return (
    <Card>
      {valuation.items.map((row, index) => (
        <PriceRow
          key={`${index}-${row.name}`}
          name={row.name}
          price={row.price}
          last={index === valuation.items.length - 1}
        />
      ))}
      {valuation.summary ? (
        <AppText raw variant='meta'>
          {valuation.summary}
        </AppText>
      ) : null}
    </Card>
  );
}

function ValuationList({ item }: { item: ItemRef | null }) {
  const api = useApi();
  const device = useDevice(item?.item_type === 'device' ? item.id : null);

  const rows: Row[] =
    item == null
      ? []
      : item.item_type === 'component'
        ? [{ id: item.id, name: item.name }]
        : (device.data?.components ?? []).map((c) => ({
            id: c.id,
            name: c.name,
          }));

  const prices = useQueries({
    queries: rows.map((row) => ({
      queryKey: catalogKeys.prices('component', row.id),
      queryFn: () => api<PriceInfo>(`/api/prices/component/${row.id}`),
      staleTime: 5 * 60_000,
    })),
  });

  if (item == null)
    return (
      <AppText variant='p'>Ogłoszenie nie ma przedmiotu z katalogu.</AppText>
    );
  if (item.item_type === 'device' && device.isPending)
    return <AppText variant='p'>Wczytywanie…</AppText>;
  if (rows.length === 0)
    return <AppText variant='p'>Brak komponentów do wyceny.</AppText>;

  return (
    <Card>
      {rows.map((row, index) => {
        const price = prices[index];
        return (
          <PriceRow
            key={row.id}
            name={row.name}
            price={price?.isPending ? '…' : medianLabel(price?.data?.medians)}
            last={index === rows.length - 1}
          />
        );
      })}
    </Card>
  );
}

export function ListingValuation({
  item,
  valuation,
}: {
  item: ItemRef | null;
  valuation: DuckValuation | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap}>
      <Button
        label='Automatyczna wycena AI Kaczki'
        variant='secondary'
        icon={open ? ChevronUp : ChevronDown}
        onPress={() => setOpen((value) => !value)}
      />
      {open ? (
        valuation ? (
          <DuckList valuation={valuation} />
        ) : (
          <ValuationList item={item} />
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 9,
  },
  name: { flex: 1, fontSize: 12 },
  price: { fontSize: 12, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
