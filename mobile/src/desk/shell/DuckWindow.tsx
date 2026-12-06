/** Kwadratowe okno Kaczki AI w panelu (miejsce na model 3D): status, kaczka i zachęta. */
import { Pressable, StyleSheet, View } from 'react-native';

import { DuckChatter } from '@/duck/DuckChatter';
import { useAssistantStatus } from '@/features/assistant/api';

import { BRAND_FONT, useDesk } from '../theme/useDesk';
import { Txt } from '../ui/kit';

export function DuckWindow({ open, onPress }: { open: boolean; onPress: () => void }) {
  const c = useDesk();
  const status = useAssistantStatus();
  const online = status.data?.enabled === true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Naczelny Złomiarz"
      onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [st.box, { borderTopColor: c.line, backgroundColor: open || hovered ? c.panel : c.bg }]}>
      <View style={st.hud}>
        <Txt size={21} color={c.accent} style={{ fontFamily: BRAND_FONT, textTransform: 'uppercase', letterSpacing: 2 }}>Naczelny Złomiarz</Txt>
        <View style={st.live}>
          <View style={[st.dot, { backgroundColor: online ? c.good : c.alert }]} />
          <Txt caps size={12} color={online ? c.good : c.alert}>{online ? 'online' : 'offline'}</Txt>
        </View>
      </View>
      <View style={st.stage} pointerEvents="none">
        <DuckChatter mode="idle" size={220} />
      </View>
      <View style={[st.say, { borderColor: c.line2, backgroundColor: c.bg }]}>
        <Txt size={14} color={c.muted}>Kwa! Zapytaj o części.</Txt>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  box: { width: '100%', aspectRatio: 1, borderTopWidth: 1, overflow: 'hidden' },
  hud: { position: 'absolute', top: 14, left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 2 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  say: { position: 'absolute', left: 14, right: 14, bottom: 12, paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1 },
});
