/** Kwadratowe okno Kaczki AI w panelu (miejsce na model 3D): status, kaczka i zachęta. */
import { Pressable, StyleSheet, View } from 'react-native';

import { DuckChatter } from '@/duck/DuckChatter';
import { useAssistantStatus } from '@/features/assistant/api';

import type { DuckHudState } from '../duck-show/types';
import { useDesk } from '../theme/useDesk';
import { Txt } from '../ui/kit';

export function DuckWindow({ open, onPress, showHud }: { open: boolean; onPress: () => void; showHud?: DuckHudState | null }) {
  const c = useDesk();
  const status = useAssistantStatus();
  const online = status.data?.enabled === true;
  const statusColor = showHud?.statusTone === 'alert' ? c.alert : showHud?.statusTone === 'weld' ? '#78d2ff' : online ? c.good : c.alert;
  const statusLabel = showHud?.statusText ?? (online ? 'online' : 'offline');
  const sayText = showHud?.say ?? 'Kwa! Zapytaj o części.';
  return (
    <Pressable
      testID="duck-window-box"
      accessibilityRole="button"
      accessibilityLabel="Naczelny Złomiarz"
      onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [st.box, { borderTopColor: c.line, backgroundColor: open || hovered ? c.panel : c.bg }]}>
      <View testID="duck-window-hud" style={st.hud}>
        <Txt bold caps size={16} color={c.accent}>Naczelny Złomiarz</Txt>
        <View style={st.live}>
          <View style={[st.dot, { backgroundColor: statusColor }]} />
          <Txt caps size={12} color={statusColor}>{statusLabel}</Txt>
        </View>
      </View>
      <View testID="duck-window-stage" style={st.stage} pointerEvents="none">
        {showHud?.hideIdleDuck ? (
          showHud.boxOverlayText ? (
            <Txt bold caps size={13} color={c.alert} style={st.overlayMsg}>{showHud.boxOverlayText}</Txt>
          ) : null
        ) : (
          <DuckChatter mode="idle" size={220} />
        )}
      </View>
      <View testID="duck-window-say" style={[st.say, { borderColor: c.line2, backgroundColor: c.bg }]}>
        <Txt size={14} color={c.muted} numberOfLines={1}>{sayText}</Txt>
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
  overlayMsg: { textAlign: 'center', letterSpacing: 1.2, lineHeight: 20, paddingHorizontal: 14 },
  say: { position: 'absolute', left: 14, right: 14, bottom: 12, paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1, zIndex: 3 },
});
