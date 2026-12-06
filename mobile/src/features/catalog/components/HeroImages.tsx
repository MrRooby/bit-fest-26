/**
 * Zdjęcie główne (`.heroimg`) z podpisem autora i licencji (`.caption`) oraz miniatury
 * pozostałych zdjęć. Bez zdjęć nic nie rysuje.
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { openDocUrl } from '@/modules/docs/openDocUrl';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { RemoteImage } from '@/ui/RemoteImage';

import { imageCredit } from '../logic';

export type HeroImage = {
  id: number;
  uri: string;
  author: string | null;
  license: string | null;
  source_url: string | null;
  uploaded_by?: string | null;
};

export function HeroImages({ images: all, alt }: { images: readonly HeroImage[]; alt: string }) {
  const { colors } = useAppTheme();
  const t = useT();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const images = all.filter((i) => i.uri);
  if (images.length === 0) return null;
  const current = images.find((i) => i.id === selectedId) ?? images[0];
  const credit = imageCredit(current);
  const parts: string[] = [];
  if (credit?.author) parts.push(`${t('Zdjęcie')}: ${credit.author}`);
  if (credit?.license) parts.push(`${t('licencja')} ${credit.license}`);

  return (
    <View>
      <RemoteImage
        uri={current.uri}
        accessibilityLabel={alt}
        style={[styles.hero, { borderColor: colors.line, backgroundColor: colors.panel2 }]}
      />
      {parts.length || current.source_url ? (
        <View style={styles.caption}>
          {parts.length ? (
            <AppText raw variant="small" style={styles.captionText}>
              {parts.join(' · ')}
            </AppText>
          ) : null}
          {current.source_url ? (
            <Pressable accessibilityRole="link" onPress={() => openDocUrl(current.source_url)} hitSlop={6}>
              <AppText variant="small" color={colors.accent} style={styles.captionText}>
                Źródło ↗
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.captionGap} />
      )}
      {images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {images.map((image) => (
            <Pressable
              key={image.id}
              accessibilityRole="button"
              accessibilityState={{ selected: image.id === current.id }}
              onPress={() => setSelectedId(image.id)}
            >
              <RemoteImage
                uri={image.uri}
                style={[styles.thumb, { borderColor: image.id === current.id ? colors.accent : colors.line }]}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { width: '100%', height: 160, borderWidth: 1, marginTop: 8 },
  caption: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 2, marginBottom: 12 },
  captionText: { fontSize: 9 },
  captionGap: { height: 12 },
  thumbs: { gap: 6, marginBottom: 8 },
  thumb: { width: 48, height: 48, borderWidth: 1 },
});
