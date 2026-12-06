/**
 * Układ PC z atrapy gui/: po lewej nazwa i okno treści, po prawej panel na całą wysokość:
 * profil, zakładki (Market, Inventory, Crafting, Katalog, Forum), rząd global server /
 * powiadomienia / ustawienia i kwadratowe okno Kaczki AI. Kaczka otwiera szufladę z czatem.
 */
import { usePathname, useRouter, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { useUnreadCount } from '@/features/community/api';
import { useNewNotificationsCount } from '@/features/notifications/api';
import { useMe } from '@/features/profile/api';
import { useInventory } from '@/features/stock/api';
import { useSettings } from '@/settings/SettingsProvider';

import { MarketDuckShow, resolveDeskScreen } from '../duck-show/MarketDuckShow';
import type { DuckHudState } from '../duck-show/types';
import { useDeskState } from '../state';
import { BRAND_FONT, DESK, useDesk } from '../theme/useDesk';
import type { IconName } from '../ui/icons';
import { useAvatarUri } from '../ui/avatars';
import { APP_NAME, BrandMark, useBrandHead } from '../ui/Brand';
import { Avatar, Icon, IconBtn, Txt } from '../ui/kit';
import { DuckWindow } from './DuckWindow';
import { DuckDrawer } from './DuckDrawer';
import { NotificationsPop } from './NotificationsPop';
import { PresentationCurtain } from './PresentationCurtain';
import { ServerPop } from './ServerPop';

type Tab = { key: string; label: string; icon: IconName; href: Href; match: string[] };

const TABS: Tab[] = [
  { key: 'market', label: 'Market', icon: 'market', href: '/market', match: ['/market', '/listing', '/chat', '/conversations'] },
  { key: 'inventory', label: 'Inventory', icon: 'inventory', href: '/stock', match: ['/stock', '/scanner'] },
  { key: 'crafting', label: 'Crafting', icon: 'crafting', href: '/crafting', match: ['/crafting', '/instruction'] },
  { key: 'catalog', label: 'Katalog', icon: 'catalog', href: '/catalog', match: ['/catalog', '/device', '/component'] },
  { key: 'forum', label: 'Forum', icon: 'forum', href: '/forum', match: ['/forum', '/thread'] },
];

function activeTab(pathname: string): string | null {
  return TABS.find((t) => t.match.some((m) => pathname === m || pathname.startsWith(`${m}/`)))?.key ?? null;
}

function MenuTab({ tab, active, badge }: { tab: Tab; active: boolean; badge?: number }) {
  const c = useDesk();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(tab.href)}
      style={({ hovered }: { hovered?: boolean }) => [
        st.tab,
        { borderColor: active ? c.accent : hovered ? c.accentLine : c.line, backgroundColor: active ? c.accent : hovered ? c.panel2 : c.bg },
      ]}>
      <Icon name={tab.icon} size={26} color={active ? c.bg : c.accent} style={{ width: 30, textAlign: 'center' }} />
      <Txt size={24} color={active ? c.bg : c.text} style={{ flex: 1, fontFamily: BRAND_FONT, fontWeight: 'normal', textTransform: 'uppercase', letterSpacing: 2 }}>{tab.label}</Txt>
      {badge ? (
        <View style={[st.badge, active ? { backgroundColor: c.bg, borderColor: c.bg } : { borderColor: c.contentLine, backgroundColor: c.contentSoft }]}>
          <Txt bold size={17} color={active ? c.accent : c.content}>{badge}</Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

function MeCard({ active }: { active: boolean }) {
  const c = useDesk();
  const router = useRouter();
  const { settings } = useSettings();
  const me = useMe();
  const name = settings.username;
  const photo = useAvatarUri(name);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(name ? '/profile' : '/start')}
      style={({ hovered }: { hovered?: boolean }) => [st.me, active && { backgroundColor: c.accentSoft }, hovered && !active && { backgroundColor: c.panel2 }]}>
      {name ? (
        <View style={[st.meAva, { borderColor: c.accent, backgroundColor: c.accentSoft }]}>
          {photo ? (
            <Image source={{ uri: photo }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
          ) : (
            <Txt bold size={25} color={c.accent}>{name.slice(0, 1).toUpperCase()}</Txt>
          )}
        </View>
      ) : (
        <Avatar name="?" size={62} />
      )}
      <View style={{ flexShrink: 1 }}>
        <Txt bold size={17} numberOfLines={1}>{name ?? 'Kto pracuje?'}</Txt>
        <Txt size={15} color={c.muted}>{name ? `@${name}` : 'wybierz użytkownika'}</Txt>
        {me.data ? (
          <Txt caps size={12} color={c.accent}>{`Poziom ${me.data.level} · ${me.data.points} pkt`}</Txt>
        ) : null}
      </View>
    </Pressable>
  );
}

export function DeskShell({ children }: { children: ReactNode }) {
  const c = useDesk();
  const router = useRouter();
  const pathname = usePathname();
  const { settings } = useSettings();
  const tab = activeTab(pathname);
  const unread = useUnreadCount().data ?? 0;
  const inventory = useInventory().data?.pages[0]?.total ?? 0;
  const newNotes = useNewNotificationsCount();
  const [pop, setPop] = useState<null | 'server' | 'notes'>(null);
  const [toolsY, setToolsY] = useState(0);
  const { duckOpen, openDuck, closeDuck } = useDeskState();
  const [showHud, setShowHud] = useState<DuckHudState | null>(null);
  const deskScreen = resolveDeskScreen(pathname);
  useBrandHead();

  return (
    <View style={[st.app, { backgroundColor: c.bg }]}>
      <View style={st.left}>
        <View style={[st.head, { borderBottomColor: c.line }]}>
          <Pressable accessibilityRole="link" accessibilityLabel={`${APP_NAME} – strona główna`} onPress={() => router.navigate('/')}>
            <BrandMark />
          </Pressable>
        </View>
        <View testID="desk-main-pane" style={[st.main, { borderColor: c.contentLine }]}>{children}</View>
      </View>

      <View style={[st.nav, { borderLeftColor: c.line, backgroundColor: c.bg }]}>
        <MeCard active={pathname === '/profile' || pathname === '/leaderboard'} />
        <View style={st.menu}>
          {TABS.map((t) => (
            <MenuTab key={t.key} tab={t} active={tab === t.key} badge={t.key === 'market' ? unread : t.key === 'inventory' && settings.username ? inventory : undefined} />
          ))}
        </View>
        <View style={st.tools} onLayout={(e) => setToolsY(e.nativeEvent.layout.y)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zmień serwer"
            onPress={() => setPop(pop === 'server' ? null : 'server')}
            style={({ hovered }: { hovered?: boolean }) => [st.server, { borderColor: hovered || pop === 'server' ? c.accentLine : c.line }]}>
            <View style={[st.dot, { backgroundColor: c.good }]} />
            <Txt caps size={14} numberOfLines={1} style={{ letterSpacing: 1.4 }}>global server</Txt>
          </Pressable>
          <IconBtn icon="bell" label="Powiadomienia" badge={newNotes} onPress={() => setPop(pop === 'notes' ? null : 'notes')} />
          <IconBtn icon="cog" label="Ustawienia" onPress={() => router.navigate('/settings')} />
        </View>
        <DuckWindow open={duckOpen} onPress={() => (duckOpen ? closeDuck() : openDuck())} showHud={showHud} />
      </View>

      <MarketDuckShow active={!duckOpen} screen={deskScreen} onHudChange={setShowHud} />
      <PresentationCurtain />
      {pop === 'server' ? <ServerPop top={toolsY} onClose={() => setPop(null)} /> : null}
      {pop === 'notes' ? <NotificationsPop top={toolsY} onClose={() => setPop(null)} /> : null}
      {duckOpen ? <DuckDrawer onClose={closeDuck} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  app: { flex: 1, flexDirection: 'row' },
  left: { flex: 1, minWidth: 0 },
  head: { height: DESK.headHeight, justifyContent: 'center', paddingHorizontal: 26, borderBottomWidth: 1 },
  main: { flex: 1, minHeight: 0, borderLeftWidth: 1 },
  nav: { width: DESK.navWidth, borderLeftWidth: 1 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 22, paddingBottom: 20, paddingHorizontal: 20 },
  meAva: { width: 62, height: 62, borderRadius: 31, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  menu: { flex: 1, minHeight: 0, paddingVertical: 16, paddingHorizontal: 14, gap: 8 },
  tab: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, borderWidth: 1 },
  badge: { minWidth: 34, paddingVertical: 2, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1 },
  tools: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 16 },
  server: { flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderWidth: 1, paddingHorizontal: 10 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
