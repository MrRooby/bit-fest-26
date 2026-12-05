/** Karta „Co mogę zrobić” z projektu: tytuł instrukcji i „3 z 4 potrzebnych komponentów”. */
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Tag } from '@/ui/Tag';

import { buildableStatus } from './logic';
import type { BuildableInstruction } from './types';

type Props = {
  item: BuildableInstruction;
  onOpen: () => void;
  onMissing: () => void;
};

export function BuildableCard({ item, onOpen, onMissing }: Props) {
  const { colors } = useAppTheme();
  const status = buildableStatus(item);
  return (
    <Card onPress={onOpen} accessibilityLabel={item.title}>
      <AppText variant="title" raw>
        {item.title}
      </AppText>
      <AppText variant="p">{`${status.label} potrzebnych komponentów`}</AppText>
      <View style={styles.row}>
        {status.complete ? (
          <Tag label="Masz wszystko" tone="good" />
        ) : (
          <>
            <Tag label={`Brakuje: ${status.missing}`} tone="warn" />
            <Pressable accessibilityRole="button" hitSlop={8} onPress={onMissing} style={styles.link}>
              <AppText bold color={colors.accent} style={styles.linkText}>
                Czego brakuje →
              </AppText>
            </Pressable>
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  link: { marginTop: 4, marginLeft: 4 },
  linkText: { fontSize: 11 },
});
