/** Lewy pasek zakładek w szerokim układzie: te same zakładki co dolna nawigacja, pionowo. */
import { Pressable, StyleSheet, View } from 'react-native';

import { toneColor } from '@/theme/tones';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { TAB_ICONS } from './tabIcons';
import { TABS } from './tabs';
import type { ActiveTab } from './useActiveTab';

export function SideBar({ tabs, width }: { tabs: ActiveTab; width: number }) {
  const { colors } = useAppTheme();
  const { active, select } = tabs;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { width, backgroundColor: colors.panel, borderRightColor: colors.line }]}
    >
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        const color = isActive ? toneColor(colors, tab.tone) : colors.muted;
        const Icon = TAB_ICONS[tab.id];
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={() => select(tab)}
            style={({ pressed }) => [
              styles.button,
              { borderBottomColor: colors.line, borderLeftColor: isActive ? color : 'transparent' },
              isActive && { backgroundColor: colors.highlight },
              pressed && !isActive && { opacity: 0.7 },
            ]}
          >
            <Icon size={18} color={color} />
            <AppText color={color} bold={isActive} style={styles.label} numberOfLines={1}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderRightWidth: 1 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingLeft: 17,
    paddingRight: 12,
    borderBottomWidth: 1,
    borderLeftWidth: 3,
  },
  label: { flexShrink: 1, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase' },
});
