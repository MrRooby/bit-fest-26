/**
 * Górny pasek z projektu: Wróć i Strona główna po lewej, Powiadomienia i Ustawienia po prawej.
 * W szerokim układzie (`wide`) jak pasek kokpitu: nazwa BIMITY po lewej i nick po prawej.
 */
import { useCanGoBack, usePathname, useRouter } from 'expo-router';
import { ArrowLeft, Bell, Camera, House, Settings } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
        {wide ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bimity"
            onPress={goHome}
            style={({ pressed }) => [styles.brand, { borderRightColor: colors.line }, pressed && { opacity: 0.7 }]}
          >
            <AppText raw bold color={colors.accent} style={styles.brandText}>
              BIMITY
            </AppText>
            <View style={[styles.cursor, { backgroundColor: colors.accent }]} />
          </Pressable>
        ) : isHome ? (
          <View style={styles.mobileBrand}>
            <AppText raw bold color={colors.accent} style={styles.brandText}>
              BIMITY
            </AppText>
            {settings.offline ? (
              <AppText raw variant="small" color={colors.muted} style={styles.offlineText}>
                OFFLINE
              </AppText>
            ) : null}
          </View>
        ) : null}
        {!isHome && !isRootTab && canGoBack ? (
          <IconButton icon={ArrowLeft} label="Wróć" onPress={() => router.back()} />
        ) : null}
        {!isHome ? <IconButton icon={House} label="Strona główna" onPress={goHome} /> : null}
      </View>
      <View style={styles.side}>
        {wide && settings.username ? (
          <AppText raw variant="small" style={styles.user} numberOfLines={1}>
            {settings.username}
          </AppText>
        ) : null}
        {!isHome && pathname !== '/scanner' && pathname !== '/scanner/' ? (
          <IconButton icon={Camera} label="Skaner" onPress={() => router.navigate('/scanner')} />
        ) : null}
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
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  side: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 32 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 14, marginRight: 4, borderRightWidth: 1 },
  mobileBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandText: { fontSize: 18, letterSpacing: 2.5 },
  offlineText: { fontSize: 10, letterSpacing: 1 },
  cursor: { width: 8, height: 14 },
  user: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', marginRight: 6 },
});
