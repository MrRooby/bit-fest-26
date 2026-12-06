/**
 * Zdjęcie z serwera przez `expo-image`: cache w pamięci i na dysku (przetrwa restart aplikacji),
 * łagodne pojawienie się po pobraniu. Adresy zdjęć mają wersję (`?v=`), więc cache się nie zestarzeje.
 */
import { Image, type ImageStyle } from 'expo-image';
import type { StyleProp } from 'react-native';

type Props = {
  uri: string;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
};

export const REMOTE_IMAGE_CACHE = 'memory-disk' as const;

export function RemoteImage({ uri, style, accessibilityLabel }: Props) {
  return (
    <Image
      source={{ uri }}
      style={style}
      contentFit="cover"
      cachePolicy={REMOTE_IMAGE_CACHE}
      recyclingKey={uri}
      transition={120}
      accessibilityLabel={accessibilityLabel}
      accessibilityIgnoresInvertColors
    />
  );
}
