/**
 * Pozycja zapasu z projektu (`.stock-entry`): klikalna karta „nazwa →” z „Ilość: N · Usterki: M”,
 * pod nią doklejony pasek widoczności (`.stock-visibility`).
 */
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';

import { itemCounts, itemTitle } from './logic';
import { PublicToggle } from './PublicToggle';
import type { InventoryItem } from './types';

type Props = {
  item: InventoryItem;
  onOpen: () => void;
  onTogglePublic: (value: boolean) => void;
};

export function StockItemCard({ item, onOpen, onTogglePublic }: Props) {
  const { colors } = useAppTheme();
  const title = itemTitle(item);
  return (
    <View style={styles.entry}>
      <Card onPress={onOpen} accessibilityLabel={title} style={styles.card}>
        <View style={styles.titleRow}>
          <AppText variant="title" raw style={styles.title}>
            {title}
            <AppText raw color={colors.muted} style={styles.arrow}>
              {' →'}
            </AppText>
          </AppText>
        </View>
        <AppText variant="p">{itemCounts(item)}</AppText>
      </Card>
      <View style={[styles.visibility, { backgroundColor: colors.panel, borderColor: colors.line }]}>
        <PublicToggle value={item.is_public} onChange={onTogglePublic} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { marginTop: 10, marginBottom: 18 },
  card: { marginVertical: 0 },
  visibility: { paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderTopWidth: 0 },
  titleRow: { flexDirection: 'row' },
  title: { flexShrink: 1 },
  arrow: { fontSize: 11 },
});
