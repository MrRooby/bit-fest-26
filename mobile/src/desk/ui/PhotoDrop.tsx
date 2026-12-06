/**
 * Zdjęcia w formularzach PC: wybór plików z dysku (przeglądarka), podgląd i wysyłka do
 * `/api/images` po zapisaniu rekordu (`uploadPhotos`).
 */
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { useApi } from '@/api/useApi';
import type { ImageItemType } from '@/api/images';

import { useDesk } from '../theme/useDesk';
import { Icon, Txt } from './kit';

export type DraftFile = { file: File; url: string };

export function usePhotoDrafts() {
  const [files, setFiles] = useState<DraftFile[]>([]);
  const api = useApi();
  const pick = useCallback((multiple: boolean) => {
    if (typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.onchange = () => {
      const chosen = Array.from(input.files ?? []).map((file) => ({ file, url: URL.createObjectURL(file) }));
      setFiles((list) => (multiple ? [...list, ...chosen] : chosen).slice(0, 6));
    };
    input.click();
  }, []);
  const remove = (i: number) => setFiles((list) => list.filter((_, k) => k !== i));
  const uploadPhotos = async (itemType: ImageItemType, itemId: number) => {
    for (const d of files) {
      const body = new FormData();
      body.append('file', d.file);
      body.append('item_type', itemType);
      body.append('item_id', String(itemId));
      await api('/api/images', { method: 'POST', body, timeoutMs: 30_000 });
    }
  };
  return { files, pick, remove, uploadPhotos };
}

export function PhotoDrop({ drafts, multiple = true }: { drafts: ReturnType<typeof usePhotoDrafts>; multiple?: boolean }) {
  const c = useDesk();
  return (
    <View style={{ gap: 10 }}>
      {drafts.files.length ? (
        <View style={st.grid}>
          {drafts.files.map((d, i) => (
            <View key={d.url} style={[st.thumb, { borderColor: c.line }]}>
              <Image source={{ uri: d.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              <Pressable accessibilityLabel="Usuń zdjęcie" onPress={() => drafts.remove(i)} style={[st.x, { backgroundColor: c.bg }]}>
                <Icon name="close" size={16} color={c.alert} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable onPress={() => drafts.pick(multiple)} style={({ hovered }: { hovered?: boolean }) => [st.drop, { borderColor: hovered ? c.content : c.contentLine, backgroundColor: c.contentSoft }]}>
        <Icon name="image" size={38} color={c.content} />
        <Txt size={16} color={c.muted}>
          <Txt bold size={16}>{multiple ? 'Wybierz zdjęcia' : 'Wybierz zdjęcie'}</Txt> z dysku
        </Txt>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  thumb: { width: 120, height: 90, borderWidth: 1 },
  x: { position: 'absolute', top: 4, right: 4, padding: 2 },
  drop: { flexDirection: 'row', alignItems: 'center', gap: 18, padding: 24, borderWidth: 1, borderStyle: 'dashed' },
});
