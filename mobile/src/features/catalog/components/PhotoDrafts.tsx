/**
 * Zdjęcia w formularzu: zrobione aparatem albo wybrane z galerii czekają lokalnie
 * i trafiają do `/api/images` po zapisaniu wpisu (`uploadDrafts`).
 */
import { Camera, ImagePlus, X } from 'lucide-react-native';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { ImageItemType } from '@/api/images';
import { deletePhoto, pickManyFromGallery, takePhoto, uploadImage, type CaptureResult, type LocalPhoto } from '@/modules/camera';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Toast';

const MAX_PHOTOS = 6;

type Props = { value: readonly LocalPhoto[]; onChange: (photos: LocalPhoto[]) => void };

function captureMessage(result: CaptureResult): string | null {
  if (result.kind === 'permission_denied') return 'Brak dostępu do aparatu.';
  if (result.kind === 'error') return result.message;
  return null;
}

export function PhotoDrafts({ value, onChange }: Props) {
  const { colors } = useAppTheme();
  const toast = useToast();
  const left = MAX_PHOTOS - value.length;

  async function camera() {
    const result = await takePhoto({ bucket: 'pending_uploads' });
    if (result.kind === 'ok') onChange([...value, result.photo]);
    const message = captureMessage(result);
    if (message) toast.show(message);
  }

  async function gallery() {
    const results = await pickManyFromGallery(left);
    const photos = results.flatMap((r) => (r.kind === 'ok' ? [r.photo] : []));
    if (photos.length) onChange([...value, ...photos].slice(0, MAX_PHOTOS));
    const message = results.map(captureMessage).find((m) => m);
    if (message) toast.show(message);
  }

  function remove(uri: string) {
    deletePhoto(uri);
    onChange(value.filter((p) => p.uri !== uri));
  }

  return (
    <View>
      {value.length ? (
        <View style={styles.row}>
          {value.map((photo) => (
            <View key={photo.uri}>
              <Image source={{ uri: photo.uri }} style={[styles.thumb, { borderColor: colors.line }]} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Usuń zdjęcie"
                onPress={() => remove(photo.uri)}
                style={[styles.remove, { backgroundColor: colors.panel, borderColor: colors.line }]}
                hitSlop={6}
              >
                <X size={12} color={colors.red} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <AppText variant="p">Zdjęcia zostaną wysłane po zapisaniu wpisu.</AppText>
      )}
      {left > 0 ? (
        <View style={styles.buttons}>
          <Button label="Zrób zdjęcie" icon={Camera} variant="secondary" onPress={camera} style={styles.button} />
          <Button label="Wybierz zdjęcie" icon={ImagePlus} variant="secondary" onPress={gallery} style={styles.button} />
        </View>
      ) : null}
    </View>
  );
}

/** Wysyła zdjęcia po kolei; zwraca liczbę nieudanych. Wysłane pliki lokalne są usuwane. */
export async function uploadDrafts(photos: readonly LocalPhoto[], itemType: ImageItemType, itemId: number): Promise<number> {
  let failed = 0;
  for (const photo of photos) {
    const result = await uploadImage(photo, itemType, itemId);
    if (result.ok) deletePhoto(photo.uri);
    else failed += 1;
  }
  return failed;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  thumb: { width: 64, height: 64, borderWidth: 1 },
  remove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 },
  button: { flex: 1, minWidth: 125 },
});
