/**
 * Tekst w stylu projektu (Space Mono). Tekst przekazany jako string jest tłumaczony
 * na język z Ustawień; `raw` wyłącza tłumaczenie (np. nazwy z bazy, nicki).
 * Nagłówki sekcji (`h2`) mają kolor z palety wyliczony z tekstu (`headingTone`).
 */
import { Children, type ReactNode } from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { useT } from '@/i18n/useT';
import { headingTone, toneColor } from '@/theme/tones';
import { FONT } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';

export type TextVariant = 'h1' | 'h2' | 'h3' | 'title' | 'body' | 'p' | 'small' | 'meta' | 'eyebrow' | 'label';

type Props = TextProps & {
  variant?: TextVariant;
  bold?: boolean;
  color?: string;
  raw?: boolean;
  children?: ReactNode;
};

export function AppText({ variant = 'body', bold, color, raw, style, children, ...rest }: Props) {
  const { colors } = useAppTheme();
  const t = useT();

  const variantColor: Record<TextVariant, string> = {
    h1: colors.text,
    h2: toneColor(colors, headingTone(Children.toArray(children).filter((c) => typeof c === 'string').join(''))),
    h3: colors.text,
    title: colors.text,
    body: colors.text,
    p: colors.muted,
    small: colors.muted,
    meta: colors.muted,
    eyebrow: colors.accent,
    label: colors.muted,
  };
  const isBrand = variant === 'h1' || variant === 'h2';
  const isBold = bold ?? (variant === 'h3' || variant === 'title');
  const fontFamily = isBrand ? FONT.brand : isBold ? FONT.bold : FONT.regular;
  const content = raw
    ? children
    : Children.map(children, (child) => (typeof child === 'string' ? t(child) : child));

  return (
    <Text
      {...rest}
      style={[
        styles.base,
        styles[variant],
        { color: color ?? variantColor[variant], fontFamily },
        style,
      ]}
    >
      {content}
    </Text>
  );
}

const styles = StyleSheet.create<Record<TextVariant | 'base', TextStyle>>({
  base: { fontSize: 14 },
  h1: { fontSize: 30, lineHeight: 36, letterSpacing: 1.8, textTransform: 'uppercase', marginTop: 3, marginBottom: 10 },
  h2: { fontSize: 19, lineHeight: 24, letterSpacing: 1.4, textTransform: 'uppercase', marginTop: 22, marginBottom: 10 },
  h3: { fontSize: 15, marginBottom: 6 },
  title: { fontSize: 15, lineHeight: 21 },
  body: { fontSize: 14, lineHeight: 21 },
  p: { fontSize: 14, lineHeight: 21, marginVertical: 8 },
  small: { fontSize: 12, lineHeight: 17 },
  meta: { fontSize: 12, lineHeight: 17, marginTop: 5 },
  eyebrow: { fontSize: 11, letterSpacing: 1.5, marginBottom: 9 },
  label: { fontSize: 11, marginTop: 12, marginBottom: 5 },
});
