/** Dolna nawigacja z projektu: pięć równych przycisków, aktywny w kolorze akcentu. */
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { toneColor } from '@/theme/tones';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { TAB_ICONS } from './tabIcons';
import { TABS } from './tabs';
import type { ActiveTab } from './useActiveTab';

export function BottomBar({ tabs }: { tabs: ActiveTab }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { active, select } = tabs;
  const [keyboardVisible, setKeyboardVisible] = useState(() =>
    Platform.OS === 'android' ? (Keyboard.isVisible?.() ?? false) : false,
  );

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (keyboardVisible) return null;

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
              { borderRightColor: colors.bottomDivider },
              isActive && { backgroundColor: colors.highlight },
              pressed && !isActive && { opacity: 0.7 },
            ]}
          >
            <Icon size={20} color={color} />
            <AppText color={color} style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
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
  label: { fontSize: 11 },
});
