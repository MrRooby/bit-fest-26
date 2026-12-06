/** Dwupoziomowy wybierak kategorii (grupa ogólna -> kategoria szczegółowa) w formie chipów. */
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from '@/ui/Chip';

import type { CategoryGroup } from '../types';

type Props = {
  groups: readonly CategoryGroup[];
  group: string;
  category: string;
  onChange: (next: { group: string; category: string }) => void;
};

export function CategoryPicker({ groups, group, category, onChange }: Props) {
  if (groups.length === 0) return null;

  const selectedGroup = group ? groups.find((g) => g.name === group) : undefined;
  const showSubcategories = !!selectedGroup && selectedGroup.categories.length > 1;

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        style={styles.scroll}
      >
        <Chip
          label="Wszystkie"
          active={!group && !category}
          onPress={() => onChange({ group: '', category: '' })}
        />
        {groups.map((g) => (
          <Chip
            key={g.name}
            label={g.name}
            raw
            active={group === g.name}
            onPress={() => onChange({ group: g.name, category: '' })}
          />
        ))}
      </ScrollView>

      {showSubcategories ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
          style={styles.subScroll}
        >
          <Chip
            label="Wszystkie w grupie"
            raw
            active={!category}
            onPress={() => onChange({ group: selectedGroup.name, category: '' })}
          />
          {selectedGroup.categories.map((cat) => (
            <Chip
              key={cat}
              label={cat}
              raw
              active={category === cat}
              onPress={() => onChange({ group: selectedGroup.name, category: cat })}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 4 },
  scroll: { flexGrow: 0, marginTop: 2, marginBottom: 8 },
  subScroll: { flexGrow: 0, marginBottom: 8 },
  row: { gap: 6 },
});
