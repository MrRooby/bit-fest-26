/** Górny pasek z projektu: Wróć i Strona główna po lewej, Powiadomienia i Ustawienia po prawej. */
import { useCanGoBack, usePathname, useRouter } from 'expo-router';
import { ArrowLeft, Bell, House, Settings } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNewNotificationsCount } from '@/features/notifications/api';
import { badgeLabel } from '@/features/notifications/logic';
import { useAppTheme } from '@/theme/useAppTheme';
import { IconButton } from '@/ui/IconButton';

export function TopBar() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const canGoBack = useCanGoBack();
  const isHome = pathname === '/';
  // Liczba nowych powiadomień od ostatniego obejrzenia (odświeżana co 60 s, tylko online).
  const newCount = useNewNotificationsCount();

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: insets.top + 16, backgroundColor: colors.bg, borderBottomColor: colors.line },
      ]}
    >
      <View style={styles.side}>
        {!isHome && canGoBack ? <IconButton icon={ArrowLeft} label="Wróć" onPress={() => router.back()} /> : null}
        {!isHome ? <IconButton icon={House} label="Strona główna" onPress={() => router.dismissTo('/')} /> : null}
      </View>
      <View style={styles.side}>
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
  side: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
});
