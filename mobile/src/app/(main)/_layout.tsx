/** Układ ekranów aplikacji jak w projekcie: górny pasek, treść, dolna nawigacja. */
import { Stack } from 'expo-router';
import { View } from 'react-native';

import { BottomBar } from '@/navigation/BottomBar';
import { TopBar } from '@/navigation/TopBar';
import { useAppTheme } from '@/theme/useAppTheme';

export default function MainLayout() {
  const { colors } = useAppTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar />
      <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'fade',
            contentStyle: { backgroundColor: colors.bg },
          }}
        />
      </View>
      <BottomBar />
    </View>
  );
}
