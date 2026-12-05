/**
 * Układ ekranów aplikacji jak w projekcie: górny pasek, treść, dolna nawigacja.
 * Od 1024 px szerokości układ kokpitu (widok „Komputer” z frontend/): zakładki w pasku po lewej,
 * treść wyśrodkowana na tle z kratą i panel boczny po prawej. Drzewo elementów jest to samo
 * w obu układach (puste miejsca zamiast pasków), żeby nawigator nie tracił historii przy zmianie.
 */
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { BottomBar } from '@/navigation/BottomBar';
import { DeskGrid } from '@/navigation/DeskGrid';
import { DeskPanel } from '@/navigation/DeskPanel';
import { SideBar } from '@/navigation/SideBar';
import { TopBar } from '@/navigation/TopBar';
import { useActiveTab } from '@/navigation/useActiveTab';
import { useWideLayout } from '@/navigation/useWideLayout';
import { useAppTheme } from '@/theme/useAppTheme';

export default function MainLayout() {
  const { colors } = useAppTheme();
  const tabs = useActiveTab();
  const desk = useWideLayout();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {desk ? <DeskGrid /> : null}
      <TopBar wide={!!desk} />
      <View style={[styles.flex, desk && styles.row]}>
        {desk ? <SideBar tabs={tabs} width={desk.navWidth} /> : null}
        <View style={[styles.flex, desk && styles.center]}>
          <View
            style={[
              styles.flex,
              desk && [styles.content, { maxWidth: desk.contentMaxWidth, borderColor: colors.line }],
            ]}
          >
            <Stack
              screenOptions={{
                headerShown: false,
                animation: 'fade',
                contentStyle: { backgroundColor: colors.bg },
              }}
            />
          </View>
        </View>
        {desk ? <DeskPanel width={desk.panelWidth} /> : null}
      </View>
      {desk ? null : <BottomBar tabs={tabs} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  center: { alignItems: 'center' },
  content: { width: '100%', borderLeftWidth: 1, borderRightWidth: 1 },
});
