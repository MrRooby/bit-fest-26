/**
 * Tekst w stylu projektu (Space Mono). Tekst przekazany jako string jest tłumaczony
 * na język z Ustawień; `raw` wyłącza tłumaczenie (np. nazwy z bazy, nicki).
 */
import { Children, type ReactNode } from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { useT } from '@/i18n/useT';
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
    h2: colors.accent,
    h3: colors.text,
    title: colors.text,
    body: colors.text,
    p: colors.muted,
    small: colors.muted,
    meta: colors.muted,
    eyebrow: colors.accent,
    label: colors.muted,
  };
  const isBold = bold ?? (variant === 'h1' || variant === 'h2' || variant === 'h3' || variant === 'title');
  const content = raw
    ? children
    : Children.map(children, (child) => (typeof child === 'string' ? t(child) : child));

  return (
    <Text
      {...rest}
      style={[
        styles.base,
        styles[variant],
        { color: color ?? variantColor[variant], fontFamily: isBold ? FONT.bold : FONT.regular },
        style,
      ]}
    >
      {content}
    </Text>
  );
}

const styles = StyleSheet.create<Record<TextVariant | 'base', TextStyle>>({
  base: { fontSize: 12 },
  h1: { fontSize: 25, lineHeight: 30, letterSpacing: -1, marginTop: 3, marginBottom: 10 },
  h2: { fontSize: 15, textTransform: 'uppercase', letterSpacing: 0.9, marginTop: 23, marginBottom: 10 },
  h3: { fontSize: 13, marginBottom: 6 },
  title: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 12, lineHeight: 18 },
  p: { fontSize: 12, lineHeight: 18.6, marginVertical: 8 },
  small: { fontSize: 10 },
  meta: { fontSize: 10, marginTop: 5 },
  eyebrow: { fontSize: 10, letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 9 },
  label: { fontSize: 10, textTransform: 'uppercase', marginTop: 12, marginBottom: 5 },
});
