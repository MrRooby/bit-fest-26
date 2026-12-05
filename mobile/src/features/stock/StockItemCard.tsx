/** Karta pozycji zapasu z projektu (`stock()`): nazwa →, „Ilość: N · Usterki: M”, przełącznik widoczności. */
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
    <Card onPress={onOpen} accessibilityLabel={title}>
      <View style={styles.titleRow}>
        <AppText variant="title" raw style={styles.title}>
          {title}
          <AppText raw color={colors.muted} style={styles.arrow}>
            {' →'}
          </AppText>
        </AppText>
      </View>
      <AppText variant="p">{itemCounts(item)}</AppText>
      <PublicToggle value={item.is_public} onChange={onTogglePublic} />
    </Card>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row' },
  title: { flexShrink: 1 },
  arrow: { fontSize: 11 },
});
