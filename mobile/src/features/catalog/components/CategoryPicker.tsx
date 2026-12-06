/** Dwupoziomowy wybierak kategorii (grupa ogólna -> kategoria szczegółowa) w formie chipów lub rozwijanych list. */
import { ScrollView, StyleSheet, View } from 'react-native';

import { Chip } from '@/ui/Chip';

import { Dropdown, type DropdownOption } from './Dropdown';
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
  const groupOptions: DropdownOption<string>[] = [
    { value: '', label: 'Wszystkie' },
    ...groups.map((g) => ({ value: g.name, label: g.name, raw: true })),
  ];
  const subOptions: DropdownOption<string>[] = showSubcategories
    ? [
        { value: '', label: 'Wszystkie w grupie' },
        ...selectedGroup.categories.map((cat) => ({ value: cat, label: cat, raw: true })),
      ]
    : [];

  return (
    <View style={styles.wrap}>
      {groupOptions.length > 3 ? (
        <Dropdown
          compact
          label="Kategoria"
          value={group}
          options={groupOptions}
          onChange={(nextGroup) => onChange({ group: nextGroup, category: '' })}
        />
      ) : (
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
      )}

      {showSubcategories ? (
        subOptions.length > 3 ? (
          <Dropdown
            compact
            label="Podkategoria"
            value={category}
            options={subOptions}
            onChange={(nextCat) => onChange({ group: selectedGroup.name, category: nextCat })}
          />
        ) : (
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
        )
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
