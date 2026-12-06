/**
 * Karta pozycji listy z projektu (`card()`): miniatura 64×64, tytuł, metadane, znaczniki.
 * Bez zdjęcia pokazuje ikonę w ramce w miejscu miniatury.
 */
import { ImageOff } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { toneColor, type Tone } from '@/theme/tones';
import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';
import { Card } from './Card';
import { RemoteImage } from './RemoteImage';

type Props = {
  title: string;
  meta?: string | null;
  extra?: string | null;
  imageUri?: string | null;
  onPress?: () => void;
  /** Znaczniki pod tytułem (np. ranga zaufania). */
  tags?: ReactNode;
  /** Element obok tytułu (np. ranga zaufania w linii z nazwą). */
  titleSuffix?: ReactNode;
  /** Prawa kolumna karty (np. cena lub typ oferty). */
  right?: ReactNode;
  /** Tytuł i metadane z bazy: bez tłumaczenia. */
  raw?: boolean;
  /** Bez miniatury (np. lista rozmów). */
  noImage?: boolean;
  /** Kolor obramowania karty z palety. */
  tone?: Tone;
  /** Kolor metadanych z palety (np. typ ogłoszenia). */
  metaTone?: Tone;
};

export function ItemCard({
  title,
  meta,
  extra,
  imageUri,
  onPress,
  tags,
  titleSuffix,
  right,
  raw = true,
  noImage,
  tone,
  metaTone,
}: Props) {
  const { colors } = useAppTheme();
  return (
    <Card onPress={onPress} accessibilityLabel={title} tone={tone}>
      <View style={styles.row}>
        {noImage ? null : imageUri ? (
          <RemoteImage uri={imageUri} style={[styles.thumb, { borderColor: colors.line }]} />
        ) : (
          <View style={[styles.thumb, styles.empty, { borderColor: colors.line, backgroundColor: colors.panel2 }]}>
            <ImageOff size={20} color={colors.muted} />
          </View>
        )}
        <View style={styles.text}>
          {titleSuffix ? (
            <View style={styles.titleRow}>
              <AppText variant="title" raw={raw} numberOfLines={2} style={styles.titleShrink}>
                {title}
              </AppText>
              <View style={styles.titleSuffix}>{titleSuffix}</View>
            </View>
          ) : (
            <AppText variant="title" raw={raw} numberOfLines={2}>
              {title}
            </AppText>
          )}
          {meta ? (
            <AppText variant="meta" raw={raw} numberOfLines={2} color={metaTone ? toneColor(colors, metaTone) : undefined}>
              {meta}
            </AppText>
          ) : null}
          {tags ? <View style={styles.tags}>{tags}</View> : null}
          {extra ? (
            <AppText variant="meta" raw={raw} numberOfLines={2}>
              {extra}
            </AppText>
          ) : null}
        </View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 64, height: 64, borderWidth: 1 },
  empty: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  titleShrink: { flexShrink: 1 },
  titleSuffix: { marginTop: -4 },
  right: { minWidth: 84, alignItems: 'flex-end', justifyContent: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap' },
});
