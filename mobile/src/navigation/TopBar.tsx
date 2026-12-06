/**
 * Górny pasek z projektu: Wróć i logo HardAware po lewej, Profil, Powiadomienia i Ustawienia po prawej.
 */
import { useCanGoBack, usePathname, useRouter } from 'expo-router';
import { ArrowLeft, Bell, Settings, User } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/desk/ui/Brand';
import { useNewNotificationsCount } from '@/features/notifications/api';
import { badgeLabel } from '@/features/notifications/logic';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { IconButton } from '@/ui/IconButton';

import { TABS } from './tabs';

export function TopBar({ wide = false }: { wide?: boolean }) {
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const canGoBack = useCanGoBack();
  const isHome = pathname === '/';
  const isRootTab = TABS.some((t) => pathname === t.href || pathname === `${t.href}/`);
  // Liczba nowych powiadomień od ostatniego obejrzenia (odświeżana co 60 s, tylko online).
  const newCount = useNewNotificationsCount();

  const goHome = () => {
    if (router.canDismiss()) {
      router.dismissTo('/');
    } else {
      router.replace('/');
    }
  };

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 16, backgroundColor: colors.bg, borderBottomColor: colors.line },
        wide && { paddingTop: insets.top + 12, paddingHorizontal: 20, backgroundColor: colors.panel },
      ]}
    >
      <View style={styles.side}>
        {!isHome && !isRootTab && canGoBack ? (
          <IconButton icon={ArrowLeft} label="Wróć" onPress={() => router.back()} />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="HardAware"
          onPress={goHome}
          hitSlop={6}
          style={({ pressed }) => pressed && { opacity: 0.7 }}
        >
          <BrandMark height={wide ? 22 : 16} gap={wide ? 8 : 5} accentColor={colors.accent} textColor={colors.text} />
        </Pressable>
      </View>
      <View style={styles.side}>
        {wide && settings.username ? (
          <AppText raw variant="small" style={styles.user} numberOfLines={1}>
            {settings.username}
          </AppText>
        ) : null}
        <IconButton
          icon={User}
          label="Profil"
          selected={pathname === '/profile' || pathname === '/leaderboard'}
          onPress={() => router.navigate('/profile')}
        />
        <IconButton
          icon={Bell}
          label="Powiadomienia"
          badge={badgeLabel(newCount)}
          onPress={() => router.navigate('/notifications')}
        />
        <IconButton icon={Settings} label="Ustawienia" onPress={() => router.navigate('/settings')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  side: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  user: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', marginRight: 6 },
});
