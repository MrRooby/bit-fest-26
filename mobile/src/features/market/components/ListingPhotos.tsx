/**
 * Zdjęcia ogłoszenia z atrybucją (`photo(…, hero)` i `caption()` z projektu).
 * Bez zdjęć ogłoszenia pokazuje zdjęcia przedmiotu z katalogu z dopiskiem.
 */
import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { imageUri, useItemImages } from '@/api/images';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import type { ListingDetail } from '../types';

type Photo = { id: number; url: string; author: string | null; license: string | null; source_url: string | null };

export function ListingPhotos({ listing }: { listing: ListingDetail }) {
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const [index, setIndex] = useState(0);
  const own = listing.images;
  const itemImages = useItemImages(listing.item?.item_type ?? 'component', own.length ? null : (listing.item?.id ?? null));
  const fromCatalog = own.length === 0;
  const photos: Photo[] = fromCatalog ? (itemImages.data?.items ?? []) : own;

  if (!photos.length) return null;
  const current = photos[Math.min(index, photos.length - 1)];
  const uri = imageUri(settings.serverUrl, current);
  // Zdjęcia wgrane przez użytkownika nie mają autora: autorem jest wystawiający.
  const author = current.author ?? (fromCatalog ? null : listing.seller.username);
  const caption = [author, current.license ? `licencja ${current.license}` : null].filter(Boolean).join(' · ');

  return (
    <View>
      {uri ? <Image source={{ uri }} style={[styles.hero, { borderColor: colors.line }]} resizeMode="cover" /> : null}
      <Pressable
        disabled={!current.source_url}
        onPress={() => {
          if (current.source_url) void Linking.openURL(current.source_url).catch(() => {});
        }}
      >
        <AppText variant="small" style={styles.caption}>
          {fromCatalog ? 'Zdjęcie przedmiotu z katalogu' : 'Zdjęcie'}
          {caption ? ': ' : ''}
          {caption ? <AppText raw variant="small" color={current.source_url ? colors.accent : colors.muted}>{caption}</AppText> : null}
        </AppText>
      </Pressable>
      {photos.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {photos.map((photo, i) => {
            const thumb = imageUri(settings.serverUrl, photo);
            return thumb ? (
              <Pressable
                key={photo.id}
                accessibilityRole="button"
                accessibilityState={{ selected: i === index }}
                onPress={() => setIndex(i)}
              >
                <Image
                  source={{ uri: thumb }}
                  style={[styles.thumb, { borderColor: i === index ? colors.accent : colors.line }]}
                  resizeMode="cover"
                />
              </Pressable>
            ) : null;
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { width: '100%', height: 160, borderWidth: 1, marginTop: 8 },
  caption: { fontSize: 9, marginTop: 2, marginBottom: 12 },
  thumbs: { gap: 6, marginBottom: 12 },
  thumb: { width: 56, height: 56, borderWidth: 1 },
});
