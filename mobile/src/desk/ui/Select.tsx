/** Rozwijana lista wyboru (na www bez natywnego <select>): przycisk i lista pod nim. */
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useDesk } from '../theme/useDesk';
import type { IconName } from './icons';
import { Floating } from './Floating';
import { Icon, Txt } from './kit';

type Props<T extends string> = {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  bare?: boolean;
};

export function Select<T extends string>({ value, options, onChange, icon, style, bare }: Props<T>) {
  const c = useDesk();
  const [open, setOpen] = useState(false);
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const close = useCallback(() => setOpen(false), []);
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <View ref={anchor} style={style}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(!open)}
        style={[st.btn, !bare && { borderWidth: 1, borderColor: c.line2, backgroundColor: c.bg }]}>
        {icon ? <Icon name={icon} size={18} color={c.content} /> : null}
        <Txt size={16} style={{ flex: 1 }} numberOfLines={1}>{current}</Txt>
        <Txt size={12} color={c.muted}>▾</Txt>
      </Pressable>
      <Floating anchor={anchor} open={open} onClose={close}>
        <View style={[st.list, { borderColor: c.contentLine, backgroundColor: c.bg }]}>
          <ScrollView style={{ maxHeight: 320 }}>
            {options.map((o) => (
              <Pressable
                key={o.value}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={({ hovered }: { hovered?: boolean }) => [st.opt, (hovered || o.value === value) && { backgroundColor: c.contentSoft }]}>
                <Txt size={15} color={o.value === value ? c.content : c.text}>{o.label}</Txt>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Floating>
    </View>
  );
}

const st = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, minHeight: 48 },
  list: { borderWidth: 1 },
  opt: { paddingVertical: 10, paddingHorizontal: 14 },
});
