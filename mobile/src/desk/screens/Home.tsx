/**
 * Landing na PC: karuzela na całe okno treści (zdjęcia z landing-photos), liczby z serwera
 * i ranking. Slajdy przewijają się co 7 s; strzałki i kropki zmieniają je ręcznie.
 */
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native';

import type { Page, UserSummary } from '@/api/types';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { alpha } from '../theme/palette';
import { useDesk } from '../theme/useDesk';
import { Icon, Txt } from '../ui/kit';
import { NetworkSlide, useNetworkData } from './NetworkSlide';

type Stats = { components: number; devices: number; instructions: number; listings: number; users: number; top: UserSummary[] };

function useNetworkStats() {
  const api = useApi();
  const { settings } = useSettings();
  return useQuery({
    queryKey: ['desk', 'network', settings.serverUrl],
    queryFn: async (): Promise<Stats> => {
      const total = (path: string, query: Record<string, string | number | boolean> = {}) =>
        api<Page<unknown>>(path, { query: { limit: 1, ...query } }).then((p) => p.total);
      const [components, devices, instructions, listings, users, top] = await Promise.all([
        total('/api/components'),
        total('/api/devices'),
        total('/api/instructions'),
        total('/api/listings', { active: true }),
        total('/api/users'),
        api<Page<UserSummary>>('/api/leaderboard', { query: { limit: 3 } }).then((p) => p.items),
      ]);
      return { components, devices, instructions, listings, users, top };
    },
    enabled: !!settings.serverUrl && !settings.offline,
    staleTime: 60_000,
  });
}

type Slide = { photo?: ImageSourcePropType; credit?: string; kicker: string; title: string; stat?: (s: Stats) => [number, string]; network?: boolean };

const SLIDES: Slide[] = [
  { photo: require('../../../assets/landing/plytki.jpg'), kicker: 'Odzysk', title: 'Każda płytka ma drugie życie.', stat: (s) => [s.components, 'komponentów w katalogu'] },
  { photo: require('../../../assets/landing/agbogbloshie.jpg'), credit: 'Agbogbloshie, Akra · fot. Kevin McElvaney', kicker: 'Warsztat', title: 'Rozbierz. Odzyskaj. Zbuduj.', stat: (s) => [s.instructions, 'instrukcji od społeczności'] },
  { kicker: 'Sieć Elektroświadomości', title: 'Stan sieci', network: true },
  { photo: require('../../../assets/landing/sterta.jpg'), kicker: 'Market', title: 'Nie wyrzucaj. Wystaw.', stat: (s) => [s.listings, 'aktywnych ogłoszeń'] },
  { photo: require('../../../assets/landing/monitor.jpg'), kicker: 'Naprawa', title: 'Naprawa to też recykling.', stat: (s) => [s.devices, 'urządzeń w katalogu'] },
];

export function DeskHome() {
  const c = useDesk();
  const stats = useNetworkStats();
  // Dane slajdu „Stan sieci” pobierane od razu, żeby wykresy były gotowe, zanim slajd się pokaże.
  useNetworkData();
  const [slide, setSlide] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const restart = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 7000);
  };
  useEffect(() => {
    restart();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);
  const go = (to: number) => {
    setSlide((to + SLIDES.length) % SLIDES.length);
    restart();
  };

  const s = SLIDES[slide];
  const stat = s.stat && stats.data ? s.stat(stats.data) : null;
  return (
    <DeskPage full>
      <View style={st.hero}>
        {s.network ? (
          <NetworkSlide />
        ) : (
          <>
            <Image source={s.photo!} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} accessibilityIgnoresInvertColors />
            <LinearGradient
              colors={[alpha(c.bg, 0.88), alpha(c.bg, 0.55), alpha(c.bg, 0)]}
              locations={[0, 0.38, 0.7]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={st.copy}>
              <Txt caps size={15} color={c.accent}>{s.kicker}</Txt>
              <Txt bold size={56} style={{ lineHeight: 66 }}>{s.title}</Txt>
              {stat ? (
                <View style={st.big}>
                  <Txt bold size={72} color={c.accent} style={{ lineHeight: 80 }}>{String(stat[0])}</Txt>
                  <Txt size={18} color={c.muted}>{stat[1]}</Txt>
                </View>
              ) : null}
            </View>
            {s.credit ? (
              <View style={[st.credit, { backgroundColor: alpha(c.bg, 0.82) }]}>
                <Txt size={12} color={c.muted}>{s.credit}</Txt>
              </View>
            ) : null}
          </>
        )}
        <Pressable accessibilityLabel="Poprzedni" onPress={() => go(slide - 1)} style={[st.arrow, { left: 14, borderColor: c.line2, backgroundColor: alpha(c.bg, 0.6) }]}>
          <Icon name="left" size={28} color={c.text} />
        </Pressable>
        <Pressable accessibilityLabel="Następny" onPress={() => go(slide + 1)} style={[st.arrow, { right: 14, borderColor: c.line2, backgroundColor: alpha(c.bg, 0.6) }]}>
          <Icon name="right" size={28} color={c.text} />
        </Pressable>
        <View style={st.dots}>
          {SLIDES.map((_, i) => (
            <Pressable key={i} accessibilityLabel={`Slajd ${i + 1}`} onPress={() => go(i)} style={[st.dot, { borderColor: c.content, backgroundColor: i === slide ? c.content : 'transparent' }]} />
          ))}
        </View>
      </View>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  hero: { flex: 1, overflow: 'hidden' },
  copy: { position: 'absolute', left: 64, bottom: 90, maxWidth: 760, gap: 14 },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 16, marginTop: 10 },
  credit: { position: 'absolute', right: 0, bottom: 0, paddingVertical: 5, paddingHorizontal: 10 },
  arrow: { position: 'absolute', top: '50%', marginTop: -28, width: 44, height: 56, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  dots: { position: 'absolute', left: 64, bottom: 40, flexDirection: 'row', gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1 },
});
