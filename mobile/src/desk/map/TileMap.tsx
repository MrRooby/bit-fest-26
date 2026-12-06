/**
 * Mapa z kafelków OpenStreetMap bez biblioteki (jak w atrapie): rzut Mercatora na piksele,
 * kafelki wokół środka, pinezki w kolorach typów. Kafelki przyciemnione i zabarwione paletą.
 */
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';

import { useDesk } from '../theme/useDesk';
import { Icon, Txt } from '../ui/kit';

export type Pin = { id: number; lat: number; lng: number; color: string; active?: boolean; onPress?: () => void };

function project(lat: number, lng: number, z: number): [number, number] {
  const n = 2 ** z * 256;
  const r = (lat * Math.PI) / 180;
  return [((lng + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}

type Props = {
  center: [number, number];
  zoom: number;
  height: number;
  pins?: Pin[];
  /** Zasięg kafelków wokół środka (w kafelkach). */
  rx?: number;
  ry?: number;
  here?: { lat: number; lng: number; label: string };
  pinSize?: number;
};

export function TileMap({ center, zoom, height, pins = [], rx = 2, ry = 1, here, pinSize = 46 }: Props) {
  const c = useDesk();
  const [cx, cy] = project(center[0], center[1], zoom);
  const tx = Math.floor(cx / 256);
  const ty = Math.floor(cy / 256);
  const tiles = [];
  for (let dx = -rx; dx <= rx; dx++) {
    for (let dy = -ry; dy <= ry; dy++) {
      tiles.push(
        <Image
          key={`${dx}:${dy}`}
          source={{ uri: `https://tile.openstreetmap.org/${zoom}/${tx + dx}/${ty + dy}.png` }}
          style={[st.tile, { marginLeft: Math.round((tx + dx) * 256 - cx), marginTop: Math.round((ty + dy) * 256 - cy) }]}
        />,
      );
    }
  }
  const pos = (lat: number, lng: number) => {
    const [x, y] = project(lat, lng, zoom);
    return { marginLeft: Math.round(x - cx), marginTop: Math.round(y - cy) };
  };
  return (
    <View style={[st.map, { height, borderColor: c.line, backgroundColor: c.bg }]}>
      <View style={[StyleSheet.absoluteFill, { filter: 'grayscale(1) invert(1) brightness(0.6) contrast(1.1)' } as object]}>
        {tiles}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.mapTint, mixBlendMode: 'color' } as object]} />
      </View>
      {here ? (
        <View pointerEvents="none" style={[st.anchor, pos(here.lat, here.lng)]}>
          <View style={st.here}>
            <Icon name="gps" size={26} color={c.content} />
            <View style={[st.hereLabel, { backgroundColor: c.bg, borderColor: c.contentLine }]}>
              <Txt bold size={14}>{here.label}</Txt>
            </View>
          </View>
        </View>
      ) : null}
      {pins.map((p) => (
        <View key={p.id} style={[st.anchor, pos(p.lat, p.lng), p.active && { zIndex: 3 }]}>
          <Pressable onPress={p.onPress} disabled={!p.onPress} style={[st.pin, { transform: [{ translateX: -pinSize / 2 }, { translateY: -pinSize * 0.92 }, { scale: p.active ? 1.25 : 1 }] }]}>
            <Icon name="where" size={pinSize} color={p.color} />
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() => Linking.openURL(`https://www.openstreetmap.org/#map=${zoom}/${center[0]}/${center[1]}`)}
        style={[st.osm, { backgroundColor: c.bg }]}>
        <Txt size={12} color={c.muted}>© OpenStreetMap</Txt>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  map: { position: 'relative', overflow: 'hidden', borderWidth: 1 },
  tile: { position: 'absolute', left: '50%', top: '50%', width: 256, height: 256 },
  anchor: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, overflow: 'visible' },
  pin: { position: 'absolute', left: 0, top: 0 },
  here: { position: 'absolute', alignItems: 'center', transform: [{ translateX: -60 }, { translateY: -16 }], width: 120 },
  hereLabel: { paddingVertical: 2, paddingHorizontal: 8, borderWidth: 1 },
  osm: { position: 'absolute', right: 0, bottom: 0, paddingVertical: 3, paddingHorizontal: 8, opacity: 0.9 },
});
