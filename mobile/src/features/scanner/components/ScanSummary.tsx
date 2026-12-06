/**
 * Akt 7: podsumowanie we wnętrzu worka. Liczba części, łączna szacowana wartość (tylko wycenione),
 * lista części i wielki przycisk „Utwórz ogłoszenie” do formularza z wypełnionymi danymi.
 */
import { useRouter, type Href } from 'expo-router';
import { ChevronRight, Megaphone, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { formatPrice } from '@/features/market/logic';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Tag } from '@/ui/Tag';
import { useToast } from '@/ui/Toast';

import { itemValue, listingParams, priceLabel, summarize } from '../logic';
import type { ScanItem, ScanResult } from '../types';
import { PartThumb } from './PartThumb';

/** Licznik wartości 0 → cel w ok. 0,9 s (bez animacji przy ograniczonym ruchu). */
function useCountUp(target: number, animate: boolean): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!animate) return;
    const steps = 24;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      setValue(step >= steps ? target : Math.round((target * step) / steps));
      if (step >= steps) clearInterval(timer);
    }, 900 / steps);
    return () => clearInterval(timer);
  }, [animate, target]);
  return animate ? value : target;
}

function ItemRow({ item, result, onOpen }: { item: ScanItem; result: ScanResult; onOpen?: () => void }) {
  const { colors } = useAppTheme();
  const value = itemValue(item);
  const content = (
    <>
      <PartThumb item={item} photo={result.demo ? null : result.photo} width={46} height={34} />
      <View style={styles.rowText}>
        <AppText raw numberOfLines={2} style={styles.rowName}>
          {item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
        </AppText>
        {item.detail ? (
          <AppText raw variant="small" numberOfLines={1}>
            {item.detail}
          </AppText>
        ) : null}
        {item.origin === 'known' ? (
          <AppText variant="small" numberOfLines={1}>
            z bazy urządzenia
          </AppText>
        ) : null}
      </View>
      <AppText bold color={value == null ? colors.muted : colors.accent} style={styles.rowPrice}>
        {priceLabel(value)}
      </AppText>
      {onOpen ? <ChevronRight size={14} color={colors.accent} /> : null}
    </>
  );
  const style = [styles.row, { borderColor: colors.line, backgroundColor: colors.bg }];
  if (!onOpen) return <View style={style}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name}
      onPress={onOpen}
      style={({ pressed }) => [style, pressed && { borderColor: colors.accent }]}
    >
      {content}
    </Pressable>
  );
}

type Props = { result: ScanResult; onNewScan: () => void };

export function ScanSummary({ result, onNewScan }: Props) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const reduced = useReducedMotion();
  const sack = summarize(result.items);
  const shownTotal = useCountUp(sack.total ?? 0, !reduced);
  const empty = result.items.length === 0;

  function createListing() {
    if (result.demo) {
      toast.show('To tylko przykład. Zrób zdjęcie swoich części, żeby utworzyć ogłoszenie.');
      return;
    }
    router.push({ pathname: '/listing/edit', params: listingParams(result) });
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <View style={[styles.box, { borderColor: colors.accent, backgroundColor: colors.panel }]}>
        <AppText variant="eyebrow">{result.demo ? 'Przykład / bez analizy AI' : 'Wnętrze worka / wycena zakończona'}</AppText>
        {result.demo ? <Tag label="Przykład" tone="warn" /> : null}
        <AppText variant="h1" accessibilityRole="header" style={styles.title}>
          Podsumowanie Twojego worka
        </AppText>
        {result.deviceTitle ? (
          <AppText raw bold color={colors.accent}>
            {result.deviceTitle}
          </AppText>
        ) : null}
        {result.demo ? (
          <AppText variant="p">
            To przykładowe zdjęcie z danymi zapisanymi w aplikacji. Ceny są przykładowe i nie pochodzą z bazy.
          </AppText>
        ) : result.summary ? (
          <AppText variant="p" raw>
            {result.summary}
          </AppText>
        ) : null}

        {empty ? (
          <AppText variant="p">
            Naczelny Złomiarz nie rozpoznał części na tym zdjęciu. Zrób zdjęcie z bliska, w dobrym świetle.
          </AppText>
        ) : (
          <>
            <View style={styles.stats}>
              <View style={[styles.stat, { borderColor: colors.line, backgroundColor: colors.bg }]}>
                <AppText variant="small" style={styles.statLabel}>
                  Części w worku
                </AppText>
                <AppText raw bold color={colors.green} style={styles.statValue}>
                  {String(sack.count)}
                </AppText>
              </View>
              <View style={[styles.stat, { borderColor: colors.line, backgroundColor: colors.bg }]}>
                <AppText variant="small" style={styles.statLabel}>
                  Łączna szacowana wartość
                </AppText>
                {sack.total == null ? (
                  <AppText bold color={colors.muted} style={styles.statNone}>
                    brak wyceny
                  </AppText>
                ) : (
                  <AppText raw bold color={colors.accent} style={styles.statValue}>
                    {`~${formatPrice(shownTotal)}`}
                  </AppText>
                )}
              </View>
            </View>
            {sack.unpricedCount > 0 ? (
              <AppText variant="small" style={styles.note}>
                {`Bez wyceny: ${sack.unpricedCount} z ${result.items.length}. Wartość liczona tylko z wycenionych części.`}
              </AppText>
            ) : null}

            <View style={styles.list}>
              {result.items.map((item) => (
                <ItemRow
                  key={item.key}
                  item={item}
                  result={result}
                  onOpen={
                    !result.demo && item.componentId != null
                      ? () => router.push(`/component/${item.componentId}` as Href)
                      : undefined
                  }
                />
              ))}
            </View>

            <Button label="Utwórz ogłoszenie" icon={Megaphone} large onPress={createListing} style={styles.cta} />
          </>
        )}
        <Button label="Nowy skan" icon={RotateCcw} variant="secondary" onPress={onNewScan} style={styles.again} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 14, paddingTop: 22, flexGrow: 1, justifyContent: 'center' },
  box: { borderWidth: 1, padding: 16 },
  title: { marginBottom: 6 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stat: { flex: 1, borderWidth: 1, padding: 10 },
  statLabel: { textTransform: 'uppercase' },
  statValue: { fontSize: 24, lineHeight: 32, marginTop: 4 },
  statNone: { fontSize: 13, marginTop: 10 },
  note: { marginTop: 8 },
  list: { gap: 6, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, padding: 6 },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 11, lineHeight: 15 },
  rowPrice: { fontSize: 11 },
  cta: { marginTop: 18, minHeight: 60 },
  again: { marginTop: 10 },
});
