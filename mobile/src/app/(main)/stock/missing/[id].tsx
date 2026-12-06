/**
 * Braki instrukcji (`GET /api/instructions/{id}/missing`): czego brakuje w zapasie
 * i kto może to mieć (publiczny zapas innych osób, ogłoszenia oddam / sprzedam / wymienię).
 */
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useMissing } from '@/features/stock/api';
import { formatPrice, holderDevice, listingTypeLabel } from '@/features/stock/logic';
import { LoadError, Loading } from '@/features/stock/StateViews';
import type { MissingComponent } from '@/features/stock/types';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { Tag } from '@/ui/Tag';
import { useWideLayout } from '@/navigation/useWideLayout';

function MissingCard({ part }: { part: MissingComponent }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const lineStyle = [styles.listline, { borderBottomColor: colors.line }];
  return (
    <Card>
      <Pressable accessibilityRole="link" onPress={() => router.push(`/component/${part.component_id}`)}>
        <AppText variant="title" raw>
          {`${part.part_number} · ${part.name}`}
          <AppText raw color={colors.muted} style={styles.arrow}>
            {' →'}
          </AppText>
        </AppText>
      </Pressable>
      <AppText variant="p">{`Potrzeba: ${part.required} · Mam: ${part.owned} · Brakuje: ${part.missing}`}</AppText>

      <AppText variant="label">Kto ma</AppText>
      {part.holders.length === 0 ? <AppText variant="meta">Nikt nie ma go w publicznym asortymencie.</AppText> : null}
      {part.holders.map((holder, index) => {
        const device = holderDevice(holder);
        return (
          <View key={`${holder.username}-${holder.device?.id ?? 0}-${index}`} style={lineStyle}>
            <AppText style={styles.lineText}>
              <AppText raw bold style={styles.lineText}>
                {holder.username}
              </AppText>
              {` · ${holder.quantity} szt.`}
              {device ? ' · w urządzeniu ' : null}
              {device ? (
                <AppText raw style={styles.lineText}>
                  {device}
                </AppText>
              ) : null}
            </AppText>
          </View>
        );
      })}

      <AppText variant="label">Ogłoszenia</AppText>
      {part.listings.length === 0 ? <AppText variant="meta">Brak aktywnych ogłoszeń.</AppText> : null}
      {part.listings.map((listing) => {
        const price = formatPrice(listing.price);
        return (
          <Pressable
            key={listing.id}
            accessibilityRole="link"
            onPress={() => router.push(`/listing/${listing.id}`)}
            style={({ pressed }) => [lineStyle, pressed && { backgroundColor: colors.panel2 }]}
          >
            <View style={styles.flex}>
              <AppText raw color={colors.accent} style={styles.lineText}>
                {listing.title}
              </AppText>
              <AppText raw variant="meta">
                {[listing.username, price, listing.device ? `${listing.device.manufacturer} ${listing.device.model}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
            </View>
            <Tag label={listingTypeLabel(listing.type)} tone={listing.type === 'give' ? 'good' : 'default'} />
          </Pressable>
        );
      })}
    </Card>
  );
}

function PhoneStockMissingScreen() {
  const router = useRouter();
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const query = useMissing(id);
  const report = query.data;

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Czego brakuje" />
        <OfflineNotice />
      </Screen>
    );
  }

  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <Heading title="Czego brakuje" description={report ? undefined : 'Brakujące komponenty instrukcji.'} />
      {report ? (
        <>
          <AppText variant="title" raw>
            {report.title}
          </AppText>
          <AppText variant="p">{`Masz ${report.owned_count} z ${report.required_count} potrzebnych komponentów.`}</AppText>
          <Button label="Otwórz instrukcję" variant="secondary" onPress={() => router.push(`/instruction/${id}`)} />
          {report.missing.length === 0 ? (
            <Card notice>
              <AppText variant="p" style={styles.flat}>
                Masz wszystkie potrzebne komponenty.
              </AppText>
            </Card>
          ) : (
            <AppText variant="h2">Brakujące komponenty</AppText>
          )}
          {report.missing.map((part) => (
            <MissingCard key={part.component_id} part={part} />
          ))}
        </>
      ) : query.isError ? (
        <LoadError error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <Loading />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  arrow: { fontSize: 11 },
  flex: { flex: 1 },
  flat: { marginVertical: 0 },
  listline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  lineText: { fontSize: 11 },
});

export default function StockMissingScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const wide = useWideLayout();
  return wide ? <Redirect href={`/instruction/${params.id}`} /> : <PhoneStockMissingScreen />;
}
