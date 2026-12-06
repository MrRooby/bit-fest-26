/** Zdjęcie rekordu z `/api/images` albo pusta ramka z ikoną (komponenty zwykle nie mają zdjęć). */
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { imageUri, useItemImages, type ImageItemType } from '@/api/images';
import { useSettings } from '@/settings/SettingsProvider';

import { useDesk } from '../theme/useDesk';
import type { IconName } from './icons';
import { Icon, Txt } from './kit';

type Props = {
  type: ImageItemType;
  id: number | null | undefined;
  /** Drugie źródło, gdy pierwsze nie ma zdjęć (np. ogłoszenie → urządzenie). */
  fallback?: { type: ImageItemType; id: number | null | undefined };
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  credit?: boolean;
  iconSize?: number;
  testID?: string;
};

export function Photo({ type, id, fallback, icon = 'chip', style, credit, iconSize = 34, testID }: Props) {
  const c = useDesk();
  const { settings } = useSettings();
  const main = useItemImages(type, id || null);
  const noMain = !id || main.isError || (main.data != null && main.data.items.length === 0);
  const alt = useItemImages(fallback?.type ?? type, noMain ? fallback?.id || null : null);
  const img = main.data?.items[0] ?? alt.data?.items[0];
  const uri = img ? imageUri(settings.serverUrl, img) : null;
  return (
    <View testID={testID} style={[st.box, { backgroundColor: c.panel2 }, style]}>
      {uri ? (
        <Image source={{ uri }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      ) : (
        <Icon name={icon} size={iconSize} color={c.dim} />
      )}
      {credit && img && (img.author || img.license) ? (
        <View style={[st.credit, { backgroundColor: c.bg }]}>
          <Txt size={12} color={c.muted}>{['fot.', img.author, img.license].filter(Boolean).join(' ')}</Txt>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  credit: { position: 'absolute', right: 0, bottom: 0, paddingVertical: 4, paddingHorizontal: 10, opacity: 0.9 },
});
