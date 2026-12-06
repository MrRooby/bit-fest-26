/**
 * Pozycja zapasu: karta z tytułem, ilością, opcjonalnym znacznikiem usterek (tylko dla urządzeń)
 * oraz przyciskiem „Wystaw”.
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Tag } from '@/ui/Tag';

import { faultsLabel, itemCounts, itemTitle } from './logic';
import type { InventoryItem } from './types';

type Props = {
  item: InventoryItem;
  onOpen: () => void;
  onSell: () => void;
};

export function StockItemCard({ item, onOpen, onSell }: Props) {
  const { colors } = useAppTheme();
  const title = itemTitle(item);
  const faults = item.device ? item.faults.length : 0;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          onPress={onOpen}
          style={({ pressed }) => [styles.main, pressed && styles.pressed]}
        >
          <View style={styles.titleRow}>
            <AppText variant="title" raw style={styles.title}>
              {title}
              <AppText raw color={colors.muted} style={styles.arrow}>
                {' →'}
              </AppText>
            </AppText>
          </View>
          <View style={styles.metaRow}>
            <AppText variant="p" style={styles.count}>
              {itemCounts(item)}
            </AppText>
            {faults > 0 ? <Tag label={faultsLabel(faults)} tone="warn" raw /> : null}
          </View>
        </Pressable>
        <Button label="Wystaw" variant="secondary" small onPress={onSell} style={styles.sellBtn} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 8, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  main: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  titleRow: { flexDirection: 'row' },
  title: { flexShrink: 1 },
  arrow: { fontSize: 11 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  count: { marginTop: 0, marginBottom: 0 },
  sellBtn: { minHeight: 36, paddingVertical: 6, paddingHorizontal: 10 },
});
