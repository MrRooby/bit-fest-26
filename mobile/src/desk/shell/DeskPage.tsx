/** Przewijane okno treści ekranu PC z odstępami z atrapy; `full` bez odstępów (karuzela). */
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { useDesk } from '../theme/useDesk';

export function DeskPage({ children, full }: { children: ReactNode; full?: boolean }) {
  const c = useDesk();
  if (full) return <View style={{ flex: 1, backgroundColor: c.bg }}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingTop: 26, paddingHorizontal: 30, paddingBottom: 40, flexGrow: 1 }}>
      {children}
    </ScrollView>
  );
}

export function Row({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: object }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}
