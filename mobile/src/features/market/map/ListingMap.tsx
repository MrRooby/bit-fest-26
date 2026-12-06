/**
 * Mapa ogłoszeń na telefonie: strona Leaflet z `mapHtml.ts` w WebView.
 * WebView nie przechodzi na inne adresy (linki z atrybucji otwiera przeglądarka systemowa).
 */
import { useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';

import { buildMapHtml, parseMapMessage, type MapPoint } from './mapHtml';

type Props = {
  points: readonly MapPoint[];
  onOpen: (id: number) => void;
  fill?: boolean;
};

const BASE_URL = 'https://bimity.local/';

export function ListingMap({ points, onOpen, fill }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const ids = useMemo(() => new Set(points.map((p) => p.id)), [points]);
  const html = useMemo(
    () => buildMapHtml(points, colors, { open: t('Zobacz ogłoszenie'), noInternet: t('Mapa wymaga internetu.') }),
    [points, colors, t],
  );

  function onMessage(event: WebViewMessageEvent) {
    const message = parseMapMessage(event.nativeEvent.data);
    if (message?.type === 'open' && ids.has(message.id)) onOpen(message.id);
  }

  return (
    <View style={[styles.box, fill ? styles.fill : styles.fixed, { borderColor: colors.line, backgroundColor: colors.bg }]}>
      <WebView
        source={{ html, baseUrl: BASE_URL }}
        originWhitelist={['*']}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={(request) => {
          if (request.url === BASE_URL || request.url === 'about:blank') return true;
          if (request.url.startsWith('https://')) Linking.openURL(request.url).catch(() => {});
          return false;
        }}
        setSupportMultipleWindows={false}
        javaScriptEnabled
        domStorageEnabled={false}
        style={[styles.webView, { backgroundColor: colors.bg }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, marginVertical: 8, overflow: 'hidden' },
  fixed: { height: 360 },
  fill: { flex: 1, minHeight: 280 },
  webView: { flex: 1 },
});
