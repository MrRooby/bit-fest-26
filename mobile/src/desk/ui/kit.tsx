/**
 * Klocki widoku PC odwzorowujące atrapę gui/: tekst, ikony, przyciski, przełączniki, znaczniki,
 * nagłówki sekcji, okruszki, liczniki, karty użytkownika i pola formularzy.
 * Kolory wyłącznie z palety (useDesk).
 */
import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';

import { TRUST_RANK_LABELS, type TrustRank } from '@/ui/trust';

import { BRAND_FONT, DESK_FONT, ICON_FONT, useDesk } from '../theme/useDesk';
import { useAvatarUri } from './avatars';
import { glyph, type IconName } from './icons';

type TxtProps = {
  children: ReactNode;
  size?: number;
  bold?: boolean;
  color?: string;
  /** Wersaliki z odstępami (etykiety, nagłówki sekcji). */
  caps?: boolean;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
};

export function Txt({ children, size = 16, bold, color, caps, numberOfLines, style }: TxtProps) {
  const c = useDesk();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[
        { fontFamily: bold ? DESK_FONT.bold : DESK_FONT.regular, fontSize: size, color: color ?? c.text, lineHeight: Math.round(size * 1.45) },
        caps && { textTransform: 'uppercase', letterSpacing: size * 0.14 },
        style,
      ]}>
      {children}
    </Text>
  );
}

export function Icon({ name, size = 20, color, style }: { name: IconName; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const c = useDesk();
  return (
    <Text style={[{ fontFamily: ICON_FONT, fontSize: size, color: color ?? c.accent, lineHeight: Math.round(size * 1.15) }, style]}>
      {glyph(name)}
    </Text>
  );
}

/** Nawigacja po kliknięciu: `href` przechodzi na ekran, `onPress` robi akcję. */
function useGo(href?: Href, onPress?: () => void) {
  const router = useRouter();
  return () => {
    if (onPress) onPress();
    else if (href) router.push(href);
  };
}

type BtnProps = {
  label: string;
  icon?: IconName;
  href?: Href;
  onPress?: () => void;
  ghost?: boolean;
  disabled?: boolean;
  busy?: boolean;
  big?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Btn({ label, icon, href, onPress, ghost, disabled, busy, big, style }: BtnProps) {
  const c = useDesk();
  const go = useGo(href, onPress);
  const fg = ghost ? c.accent : c.bg;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={go}
      style={({ hovered }: { hovered?: boolean }) => [
        s.btn,
        big && s.btnBig,
        { backgroundColor: ghost ? (hovered ? c.accentSoft : 'transparent') : c.accent, borderColor: ghost ? c.accentLine : c.accent, opacity: disabled ? 0.4 : hovered && !ghost ? 0.9 : 1 },
        style,
      ]}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon ? <Icon name={icon} size={big ? 18 : 16} color={fg} /> : null}
      <Txt bold caps size={big ? 15 : 14} color={fg} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function IconBtn({ icon, onPress, href, label, size = 52, badge }: { icon: IconName; onPress?: () => void; href?: Href; label: string; size?: number; badge?: number }) {
  const c = useDesk();
  const go = useGo(href, onPress);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={go}
      style={({ hovered }: { hovered?: boolean }) => [s.iconBtn, { width: size, height: size, borderColor: hovered ? c.accentLine : c.line }]}>
      {({ hovered }: { hovered?: boolean }) => (
        <>
          <Icon name={icon} size={22} color={hovered ? c.accent : c.muted} />
          {badge ? (
            <View style={[s.badgeDot, { backgroundColor: c.content }]}>
              <Txt bold size={12} color={c.bg}>{badge}</Txt>
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

export type SegOption<K extends string> = { key: K; label?: string; icon?: IconName; title?: string };

export function Seg<K extends string>({ options, value, onChange }: { options: SegOption<K>[]; value: K; onChange: (key: K) => void }) {
  const c = useDesk();
  return (
    <View style={[s.seg, { borderColor: c.line2 }]}>
      {options.map((o, i) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            accessibilityLabel={o.title ?? o.label}
            onPress={() => onChange(o.key)}
            style={[s.segBtn, i > 0 && { borderLeftWidth: 1, borderLeftColor: c.line2 }, on && { backgroundColor: c.contentSoft }]}>
            {o.icon ? <Icon name={o.icon} size={20} color={on ? c.content : c.muted} /> : null}
            {o.label ? <Txt size={14} caps color={on ? c.content : c.muted}>{o.label}</Txt> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, active, onPress, tone }: { label: string; active?: boolean; onPress?: () => void; tone?: string }) {
  const c = useDesk();
  const col = tone ?? c.content;
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, { borderColor: active ? col : c.line2, backgroundColor: active ? (tone ? col : c.contentSoft) : 'transparent' }]}>
      <Txt size={14} color={active ? (tone ? c.bg : col) : tone ?? c.muted}>{label}</Txt>
    </Pressable>
  );
}

export type ListingKind = 'sell' | 'give' | 'seek' | 'trade';
export const TYPE_LABEL: Record<ListingKind, string> = { sell: 'sprzedam', give: 'oddam', seek: 'szukam', trade: 'wymienię' };

export function TypeTag({ type, big }: { type: ListingKind; big?: boolean }) {
  const c = useDesk();
  return (
    <View style={[s.tag, big && s.tagBig, { backgroundColor: c.types[type], borderColor: c.types[type] }]}>
      <Txt caps size={big ? 14 : 12} color={type === 'seek' ? c.seekInk : c.bg}>{TYPE_LABEL[type]}</Txt>
    </View>
  );
}

export function Tag({ label, tone }: { label: string; tone?: string }) {
  const c = useDesk();
  return (
    <View style={[s.tag, { borderColor: tone ?? c.line2 }]}>
      <Txt caps size={12} color={tone ?? c.muted}>{label}</Txt>
    </View>
  );
}

export function TrustBadge({ points, rank }: { points: number; rank: TrustRank }) {
  const c = useDesk();
  const col = rank === 'new' ? c.accent : rank === 'confirmed' ? c.content : c.good;
  return (
    <View style={[s.trust, { borderColor: col, backgroundColor: rank === 'new' ? c.accentSoft : rank === 'confirmed' ? c.contentSoft : c.goodSoft }]}>
      <Icon name="check" size={16} color={col} />
      <Txt bold size={15} color={col}>{TRUST_RANK_LABELS[rank]}</Txt>
      <Txt size={15} color={col} style={{ opacity: 0.8 }}>{points} pkt zaufania</Txt>
    </View>
  );
}

export function SectionTitle({ title, right, style }: { title: string; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useDesk();
  return (
    <View style={[s.section, style]}>
      <Txt size={21} color={c.content} style={{ fontFamily: BRAND_FONT, textTransform: 'uppercase', letterSpacing: 2 }}>{title}</Txt>
      <View style={[s.sectionLine, { backgroundColor: c.line }]} />
      {right}
    </View>
  );
}

export type Crumb = { label: string; href?: Href };

export function Crumbs({ items }: { items: Crumb[] }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <View style={s.crumbs}>
      {items.map((it, i) => (
        <View key={`${it.label}-${i}`} style={s.crumbItem}>
          {i > 0 ? <Txt size={14} color={c.dim}>/</Txt> : null}
          {it.href ? (
            <Pressable onPress={() => router.push(it.href!)}>
              <Txt caps size={14} color={c.content}>{it.label}</Txt>
            </Pressable>
          ) : (
            <Txt caps size={14} color={c.muted} numberOfLines={1}>{it.label}</Txt>
          )}
        </View>
      ))}
    </View>
  );
}

export function Stats({ items }: { items: { value: ReactNode; label: string }[] }) {
  const c = useDesk();
  const tops = [c.content, c.accent, c.content, c.good];
  return (
    <View style={[s.stats, { borderColor: c.line, backgroundColor: c.line }]}>
      {items.map((it, i) => (
        <View key={it.label} style={[s.stat, { backgroundColor: c.panel, borderTopColor: tops[i % 4] }]}>
          <Txt bold size={30} color={tops[i % 4]}>{it.value}</Txt>
          <Txt caps size={12} color={c.muted}>{it.label}</Txt>
        </View>
      ))}
    </View>
  );
}

export function Avatar({ name, size = 46 }: { name: string; size?: number }) {
  const c = useDesk();
  const uri = useAvatarUri(name);
  return (
    <View style={[s.ava, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.content }]}>
      {uri ? (
        <Image source={{ uri }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      ) : (
        <Txt bold size={Math.round(size * 0.42)} color={c.bg}>{name.slice(0, 1).toUpperCase()}</Txt>
      )}
    </View>
  );
}

export function UserCard({ username, level, points, note, plain }: { username: string; level?: number; points?: number; note?: string; plain?: boolean }) {
  const c = useDesk();
  const router = useRouter();
  const meta = [level != null ? `Poziom ${level}` : null, points != null ? `${points} pkt` : null, note].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push(`/person/${encodeURIComponent(username)}`)}
      style={({ hovered }: { hovered?: boolean }) => [s.user, !plain && { borderWidth: 1, borderColor: hovered ? c.contentLine : c.line, backgroundColor: c.panel }]}>
      <Avatar name={username} />
      <View style={{ flexShrink: 1 }}>
        <Txt bold size={18}>{username}</Txt>
        {meta ? <Txt size={14} color={c.muted}>{meta}</Txt> : null}
      </View>
    </Pressable>
  );
}

export function Field({ label, children, style }: { label: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useDesk();
  return (
    <View style={[{ gap: 8 }, style]}>
      <Txt caps size={13} color={c.content}>{label}</Txt>
      {children}
    </View>
  );
}

export function Input({ style, multiline, ...props }: TextInputProps & { style?: StyleProp<TextStyle> }) {
  const c = useDesk();
  return (
    <TextInput
      placeholderTextColor={c.dim}
      multiline={multiline}
      {...props}
      style={[
        s.input,
        { borderColor: c.line2, backgroundColor: c.bg, color: c.text, fontFamily: DESK_FONT.regular },
        multiline && { minHeight: 110, textAlignVertical: 'top' },
        style,
      ]}
    />
  );
}

export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (v: number) => void; min?: number }) {
  const c = useDesk();
  return (
    <View style={[s.stepper, { borderColor: c.contentLine }]}>
      <Pressable accessibilityLabel="Mniej" onPress={() => onChange(Math.max(min, value - 1))} style={[s.stepBtn, { backgroundColor: c.contentSoft }]}>
        <Txt size={22} color={c.content}>−</Txt>
      </Pressable>
      <View style={[s.stepVal, { borderColor: c.contentLine }]}>
        <Txt bold size={22}>{value}</Txt>
      </View>
      <Pressable accessibilityLabel="Więcej" onPress={() => onChange(value + 1)} style={[s.stepBtn, { backgroundColor: c.contentSoft }]}>
        <Txt size={22} color={c.content}>+</Txt>
      </Pressable>
    </View>
  );
}

export function Meter({ value, full, height = 4 }: { value: number; full?: boolean; height?: number }) {
  const c = useDesk();
  return (
    <View style={{ height, backgroundColor: c.line }}>
      <View style={{ height, width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: full ? c.good : c.content }} />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const c = useDesk();
  return <Txt size={15} color={c.muted}>{text}</Txt>;
}

/** Stan zapytania: ładowanie albo błąd zamiast treści. */
export function QueryGate({ loading, error, children }: { loading: boolean; error: unknown; children: ReactNode }) {
  const c = useDesk();
  if (loading) return <ActivityIndicator color={c.content} style={{ alignSelf: 'flex-start', margin: 20 }} />;
  if (error) return <Txt size={16} color={c.alert}>{error instanceof Error ? error.message : 'Coś poszło nie tak.'}</Txt>;
  return <>{children}</>;
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  const c = useDesk();
  return (
    <View style={s.pageHead}>
      <Txt size={40} color={c.content} style={{ fontFamily: BRAND_FONT, textTransform: 'uppercase', letterSpacing: 3 }}>{title}</Txt>
      {children}
    </View>
  );
}

export const s = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 16, borderWidth: 1 },
  btnBig: { paddingVertical: 16 },
  iconBtn: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  badgeDot: { position: 'absolute', top: -8, right: -8, minWidth: 22, height: 22, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', borderWidth: 1 },
  segBtn: { minWidth: 46, height: 44, paddingHorizontal: 12, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  chip: { paddingVertical: 5, paddingHorizontal: 11, borderWidth: 1 },
  tag: { alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: 8, borderWidth: 1 },
  tagBig: { paddingVertical: 4, paddingHorizontal: 10 },
  trust: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
  sectionLine: { flex: 1, height: 1 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' },
  crumbItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stats: { flexDirection: 'row', gap: 1, borderWidth: 1, marginBottom: 24 },
  stat: { flex: 1, paddingVertical: 16, paddingHorizontal: 20, borderTopWidth: 2 },
  ava: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  user: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  input: { borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, fontSize: 16, outlineStyle: 'none' } as unknown as TextStyle,
  stepper: { flexDirection: 'row', borderWidth: 1, alignSelf: 'flex-start' },
  stepBtn: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  stepVal: { minWidth: 66, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderRightWidth: 1 },
  pageHead: { flexDirection: 'row', alignItems: 'center', gap: 18, marginBottom: 20, flexWrap: 'wrap' },
});
