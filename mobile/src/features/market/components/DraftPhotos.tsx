/**
 * Zdjęcia w formularzu ogłoszenia (moduł aparatu Kamila): przed zapisem trafiają do kolejki
 * szkicu (`enqueueDraftPhoto`), a po zapisie formularz woła `attachToItem(draftId, 'listing', id)`.
 */
import { Camera, ImagePlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import {
  enqueueDraftPhoto,
  pickManyFromGallery,
  removeEntry,
  takePhoto,
  type CaptureResult,
} from '@/modules/camera';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Toast';

const MAX_PHOTOS = 6;

type DraftPhoto = { entryId: string; uri: string };

export function DraftPhotos({ draftId }: { draftId: string }) {
  const { colors } = useAppTheme();
  const t = useT();
  const toast = useToast();
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  async function accept(results: CaptureResult[]) {
    const added: DraftPhoto[] = [];
    for (const result of results) {
      if (result.kind === 'ok') {
        const entry = await enqueueDraftPhoto(draftId, result.photo);
        added.push({ entryId: entry.id, uri: result.photo.uri });
      } else if (result.kind === 'permission_denied') {
        toast.show('Brak dostępu do aparatu. Zezwól na niego w ustawieniach telefonu.');
      } else if (result.kind === 'error') {
        toast.show(result.message);
      }
    }
    if (added.length) setPhotos((list) => [...list, ...added]);
  }

  async function run(source: 'camera' | 'gallery') {
    if (busy) return;
    setBusy(true);
    try {
      const options = { bucket: 'pending_uploads' as const, context: { purpose: 'draft', form: 'listing', draftId } };
      const results =
        source === 'camera'
          ? [await takePhoto(options)]
          : await pickManyFromGallery(Math.max(1, MAX_PHOTOS - photos.length), options);
      await accept(results);
    } catch {
      toast.show('Nie udało się dodać zdjęcia.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(photo: DraftPhoto) {
    setPhotos((list) => list.filter((p) => p.entryId !== photo.entryId));
    await removeEntry(photo.entryId).catch(() => {});
  }

  const full = photos.length >= MAX_PHOTOS;

  return (
    <View>
      <AppText variant="label">Zdjęcia</AppText>
      {photos.length ? (
        <View style={styles.grid}>
          {photos.map((photo) => (
            <View key={photo.entryId} style={[styles.thumbWrap, { borderColor: colors.line }]}>
              <Image source={{ uri: photo.uri }} style={styles.thumb} resizeMode="cover" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Usuń zdjęcie')}
                hitSlop={6}
                onPress={() => void remove(photo)}
                style={[styles.remove, { backgroundColor: colors.panel, borderColor: colors.line }]}
              >
                <X size={14} color={colors.red} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <AppText variant="meta">Zdjęcia zostaną wysłane po zapisaniu ogłoszenia.</AppText>
      )}
      <View style={styles.actions}>
        <Button
          label="Zrób zdjęcie"
          icon={Camera}
          variant="secondary"
          disabled={busy || full}
          onPress={() => void run('camera')}
          style={styles.flex}
        />
        <Button
          label="Z galerii"
          icon={ImagePlus}
          variant="secondary"
          disabled={busy || full}
          onPress={() => void run('gallery')}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  thumbWrap: { width: 72, height: 72, borderWidth: 1 },
  thumb: { width: '100%', height: '100%' },
  remove: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 22,
    height: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  flex: { flexGrow: 1, flexBasis: 125 },
});
