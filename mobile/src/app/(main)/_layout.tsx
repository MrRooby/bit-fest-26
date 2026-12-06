/**
 * Układ ekranów. Telefon: górny pasek, treść, dolna nawigacja (projekt z Canvy).
 * Od 1024 px szerokości widok PC z atrapy gui/: okno treści i panel boczny z zakładkami i kaczką.
 */
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { DeskShell } from '@/desk/shell/DeskShell';
import { DeskStateProvider } from '@/desk/state';
import { useDesk } from '@/desk/theme/useDesk';
import { BottomBar } from '@/navigation/BottomBar';
import { TopBar } from '@/navigation/TopBar';
import { useActiveTab } from '@/navigation/useActiveTab';
import { useWideLayout } from '@/navigation/useWideLayout';
import { useAppTheme } from '@/theme/useAppTheme';

function DeskLayout() {
  const c = useDesk();
  return (
    <DeskStateProvider>
      <DeskShell>
          <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: c.bg } }} />
      </DeskShell>
    </DeskStateProvider>
  );
}

function PhoneLayout() {
  const { colors } = useAppTheme();
  const tabs = useActiveTab();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar wide={false} />
      <View style={styles.flex}>
        <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: colors.bg } }} />
      </View>
      <BottomBar tabs={tabs} />
    </View>
  );
}

export default function MainLayout() {
  return useWideLayout() ? <DeskLayout /> : <PhoneLayout />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
