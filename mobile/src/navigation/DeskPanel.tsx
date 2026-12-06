/**
 * Prawy panel boczny kokpitu (`desk-sidebar` z frontend/): telemetria (KPI ogłoszeń i zapasu),
 * skróty do AI Kaczki, skanera i dodawania ogłoszenia oraz najnowsze aktywne ogłoszenia.
 * W trybie offline bez zapytań do serwera.
 */
import { usePathname, useRouter, type Href } from 'expo-router';
import { ArrowRight, Camera, MessageCircle, Plus } from 'lucide-react-native';
import type { ComponentType } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useDeskInventory, useDeskListings, useDeskRefreshOnNavigate } from '@/features/desk/api';
import { deskStatus, kpiText, listingHead, listingTone, type DeskTone } from '@/features/desk/logic';
import { useSettings } from '@/settings/SettingsProvider';
import type { ThemeColors } from '@/theme/themes';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

type Icon = ComponentType<{ size?: number; color?: string }>;

function toneColor(tone: DeskTone, colors: ThemeColors): string {
  if (tone === 'ok') return colors.green;
  if (tone === 'warn') return colors.red;
  return colors.accent;
}

function SectionHead({ title }: { title: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.headRow}>
      <AppText bold color={colors.accent} style={styles.head}>
        {title}
      </AppText>
      <View style={[styles.rule, { borderTopColor: colors.line }]} />
    </View>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.kpi, { borderColor: colors.line, backgroundColor: colors.bg }]}>
      <AppText variant="small" style={styles.kpiLabel} numberOfLines={1}>
        {label}
      </AppText>
      <AppText raw bold style={styles.kpiValue}>
        {value}
      </AppText>
    </View>
  );
}

function Action({ label, icon: ActionIcon, href, highlight }: { label: string; icon: Icon; href: Href; highlight?: boolean }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const color = highlight ? colors.accent : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.action,
        { borderColor: highlight || pressed ? colors.accent : colors.line, backgroundColor: colors.bg },
        pressed && { backgroundColor: colors.highlight },
      ]}
    >
      <ActionIcon size={16} color={color} />
      <AppText bold color={color} style={styles.actionLabel} numberOfLines={1}>
        {label}
      </AppText>
      <ArrowRight size={16} color={color} />
    </Pressable>
  );
}

function Message({ title, text }: { title: string; text: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.alert, { borderColor: colors.line, backgroundColor: colors.bg }]}>
      <AppText bold color={colors.accent} style={styles.alertHead}>
        {title}
      </AppText>
      <AppText variant="small" style={styles.alertText}>
        {text}
      </AppText>
    </View>
  );
}

function ActiveListings() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const listings = useDeskListings();

  if (listings.isPending) return <Message title="○ Ładowanie…" text="Pobieranie ogłoszeń z serwera." />;
  if (listings.isError) return <Message title="▲ Brak połączenia" text="Nie udało się pobrać ogłoszeń z serwera." />;
  const items = listings.data.items;
  if (items.length === 0) return <Message title="○ Brak ogłoszeń" text="Dodaj pierwsze ogłoszenie do bazy." />;

  return (
    <>
      {items.map((l) => (
        <Pressable
          key={l.id}
          accessibilityRole="link"
          onPress={() => router.push(`/listing/${l.id}`)}
          style={({ pressed }) => [
            styles.alert,
            { borderColor: pressed ? colors.accent : colors.line, backgroundColor: pressed ? colors.panel2 : colors.bg },
          ]}
        >
          <AppText bold color={toneColor(listingTone(l.type), colors)} style={styles.alertHead} numberOfLines={1}>
            {listingHead(l)}
          </AppText>
          <AppText raw variant="small" color={colors.text} style={styles.alertText} numberOfLines={2}>
            {`${l.title} (${l.seller.username}) →`}
          </AppText>
        </Pressable>
      ))}
    </>
  );
}

export function DeskPanel({ width }: { width: number }) {
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const offline = settings.offline;
  const listings = useDeskListings();
  const inventory = useDeskInventory();
  useDeskRefreshOnNavigate(usePathname());
  const status = deskStatus({
    offline,
    isError: listings.isError || inventory.isError,
    isSuccess: listings.isSuccess,
  });

  return (
    <View style={[styles.panel, { width, backgroundColor: colors.panel, borderLeftColor: colors.line }]}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={[styles.section, { borderBottomColor: colors.line }]}>
          <SectionHead title="Telemetria bazy" />
          <AppText bold color={toneColor(status.tone, colors)} style={styles.status}>
            {status.label}
          </AppText>
          <View style={styles.kpiGrid}>
            <Kpi label="Ogłoszenia" value={offline ? '—' : kpiText(listings.data?.total)} />
            <Kpi label="Mój zapas" value={offline ? '—' : kpiText(inventory.data?.total)} />
          </View>
          <View style={styles.actions}>
            <Action label="Naczelny Złomiarz (czat)" icon={MessageCircle} href="/duck-chat" highlight />
            <Action label="Skaner zdjęć + wycena" icon={Camera} href="/scanner" />
            <Action label="Dodaj ogłoszenie" icon={Plus} href="/listing/edit" />
          </View>
        </View>
        <View style={[styles.section, styles.last]}>
          <SectionHead title="Aktywne ogłoszenia" />
          {offline ? (
            <Message title="◆ Tryb offline" text="Panel nie łączy się z serwerem. Włącz tryb online w Ustawieniach." />
          ) : (
            <ActiveListings />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderLeftWidth: 1 },
  section: { paddingVertical: 18, paddingHorizontal: 20, borderBottomWidth: 1 },
  last: { borderBottomWidth: 0 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  head: { fontSize: 13, letterSpacing: 1, textTransform: 'uppercase' },
  rule: { flex: 1, borderTopWidth: 1 },
  status: { fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 12 },
  kpiGrid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  kpi: { flex: 1, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12 },
  kpiLabel: { fontSize: 11, textTransform: 'uppercase', marginBottom: 4 },
  kpiValue: { fontSize: 26, lineHeight: 30 },
  actions: { gap: 8 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  actionLabel: { flex: 1, fontSize: 12, letterSpacing: 0.7, textTransform: 'uppercase' },
  alert: { borderWidth: 1, paddingVertical: 11, paddingHorizontal: 13, marginBottom: 8 },
  alertHead: { fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 4 },
  alertText: { fontSize: 12, lineHeight: 17 },
});
