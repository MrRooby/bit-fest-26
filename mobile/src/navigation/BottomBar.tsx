/** Dolna nawigacja z projektu: pięć równych przycisków, aktywny w kolorze akcentu. */
import { usePathname, useRouter } from 'expo-router';
import { LayoutGrid, MapPin, Package, User, Users } from 'lucide-react-native';
import { useState, type ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { DEFAULT_TAB, TABS, tabForPath, type TabId } from './tabs';

const TAB_ICONS: Record<TabId, ComponentType<{ size?: number; color?: string }>> = {
  catalog: LayoutGrid,
  stock: Package,
  market: MapPin,
  community: Users,
  profile: User,
};

export function BottomBar() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  // Zakładka zależy od poprzedniej, więc trzymamy ją w stanie i poprawiamy przy zmianie ścieżki
  // (wzorzec „aktualizacja stanu przy zmianie propsa” z dokumentacji React, bez efektu).
  const [state, setState] = useState<{ path: string; tab: TabId }>(() => ({
    path: pathname,
    tab: tabForPath(pathname, DEFAULT_TAB),
  }));
  if (state.path !== pathname) {
    setState({ path: pathname, tab: tabForPath(pathname, state.tab) });
  }
  const active = state.path === pathname ? state.tab : tabForPath(pathname, state.tab);

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { paddingBottom: insets.bottom, backgroundColor: colors.bottomBar, borderTopColor: colors.line },
      ]}
    >
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        const color = isActive ? colors.accent : colors.muted;
        const Icon = TAB_ICONS[tab.id];
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={() => {
              setState({ path: pathname, tab: tab.id });
              router.navigate(tab.href);
            }}
            style={({ pressed }) => [
              styles.button,
              { borderRightColor: colors.bottomDivider },
              isActive && { backgroundColor: colors.highlight },
              pressed && !isActive && { opacity: 0.7 },
            ]}
          >
            <Icon size={20} color={color} />
            <AppText color={color} style={styles.label} numberOfLines={1}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1 },
  button: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 1,
    borderRightWidth: 1,
  },
  label: { fontSize: 9 },
});
