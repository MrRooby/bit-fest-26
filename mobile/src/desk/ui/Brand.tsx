/** Znak HardAware na PC: logo w kolorze akcentu i napis w kolorze tekstu; w przeglądarce też tytuł karty i favicon z palety. */
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useDesk } from '../theme/useDesk';
import { LOGO_PATHS, LOGO_VIEWBOX, WORDMARK_PATH, WORDMARK_VIEWBOX } from './brandPaths';

export const APP_NAME = 'HardAware';

export function BrandMark({
  height = 30,
  accentColor,
  textColor,
  gap = 10,
}: {
  height?: number;
  accentColor?: string;
  textColor?: string;
  gap?: number;
}) {
  const c = useDesk();
  const accent = accentColor ?? c.accent;
  const text = textColor ?? c.text;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap }}>
      <Svg width={height * 1.7} height={height} viewBox={LOGO_VIEWBOX}>
        {LOGO_PATHS.map((d) => <Path key={d} d={d} fill={accent} />)}
      </Svg>
      <Svg width={height * 6.7} height={height} viewBox={WORDMARK_VIEWBOX}>
        <Path d={WORDMARK_PATH} fill={text} />
      </Svg>
    </View>
  );
}

/** Tytuł karty i favicon (tylko www). */
export function useBrandHead() {
  const c = useDesk();
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = APP_NAME;
    const paths = LOGO_PATHS.map((d) => `<path d="${d}"/>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${c.bg}"/><g fill="${c.accent}" transform="translate(5 18.5) scale(0.659)">${paths}</g></svg>`;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.type = 'image/svg+xml';
    link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }, [c.bg, c.accent]);
}
