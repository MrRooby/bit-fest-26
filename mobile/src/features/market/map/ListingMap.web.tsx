/**
 * Mapa ogłoszeń na www: ta sama strona Leaflet co na telefonie (`mapHtml.ts`), w iframe.
 * Wiadomości przyjmowane tylko z tej ramki.
 */
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';

import { buildMapHtml, parseMapMessage, type MapPoint } from './mapHtml';

type Props = {
  points: readonly MapPoint[];
  onOpen: (id: number) => void;
};

export function ListingMap({ points, onOpen }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const html = useMemo(
    () => buildMapHtml(points, colors, { open: t('Zobacz ogłoszenie'), noInternet: t('Mapa wymaga internetu.') }),
    [points, colors, t],
  );
  const ids = useMemo(() => new Set(points.map((p) => p.id)), [points]);
  const openRef = useRef(onOpen);

  useEffect(() => {
    openRef.current = onOpen;
  }, [onOpen]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const message = parseMapMessage(event.data);
      if (message?.type === 'open' && ids.has(message.id)) openRef.current(message.id);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [ids]);

  return (
    <View style={[styles.box, { borderColor: colors.line, backgroundColor: colors.bg }]}>
      <iframe
        ref={frame}
        title={t('Mapa')}
        srcDoc={html}
        sandbox="allow-scripts allow-popups"
        style={{ border: 0, width: '100%', height: '100%' }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: 360, borderWidth: 1, marginVertical: 12, overflow: 'hidden' },
});
