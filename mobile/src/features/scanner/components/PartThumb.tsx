/** Miniatura części: wycinek zdjęcia z ramki VLM, zdjęcie przykładowe albo ikona kategorii. */
import { Cpu } from 'lucide-react-native';
import { Image, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';

import { cropLayout } from '../logic';
import type { ScanItem, ScanPhoto } from '../types';

type Props = { item: ScanItem; photo: ScanPhoto | null; width: number; height: number };

export function PartThumb({ item, photo, width, height }: Props) {
  const { colors } = useAppTheme();
  const frame = [styles.frame, { width, height, borderColor: colors.line, backgroundColor: colors.bg }];
  if (item.image) {
    return (
      <View style={frame}>
        <Image source={item.image} style={styles.fill} resizeMode="cover" accessibilityIgnoresInvertColors />
      </View>
    );
  }
  const crop = item.bbox && photo ? cropLayout(item.bbox, photo, { width, height }) : null;
  if (crop && photo) {
    return (
      <View style={frame}>
        <Image
          source={photo.source}
          style={{ position: 'absolute', width: crop.width, height: crop.height, left: crop.left, top: crop.top }}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }
  return (
    <View style={[frame, styles.center]}>
      <Cpu size={Math.max(14, Math.min(width, height) * 0.45)} color={colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
