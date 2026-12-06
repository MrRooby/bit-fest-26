/**
 * Ustawienia na PC (atrapa: `settingsView()` i `paletteCard()`): serwer, użytkownik, paleta
 * (gotowe zestawy, osiem miejsc z wyborem koloru, wklejenie ośmiu kodów) i pobrane dane.
 */
import { useQueryClient } from '@tanstack/react-query';
import { createElement, useState, type ChangeEvent, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { apiRequest, describeError, normalizeServerUrl } from '@/api/client';
import type { ServerInfo } from '@/api/types';
import { OFFLINE_SUPPORTED, useOfflineStatus, useRemovePackage, useSyncPackage } from '@/features/offline/api';
import { countsLabel, formatBytes, formatSyncDate } from '@/features/offline/logic';
import type { PackageName, PackageState } from '@/features/offline/types';
import { useMe } from '@/features/profile/api';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { useServerInfo } from '../shell/ServerPop';
import { PALETTE_SLOTS, PRESETS, SLOT_LABELS, isHex, type PaletteColors, type PaletteSlot, type PresetId } from '../theme/palette';
import { useDesk } from '../theme/useDesk';
import type { IconName } from '../ui/icons';
import { Btn, Empty, Icon, Input, PageHead, SectionTitle, Txt, UserCard } from '../ui/kit';

export function DeskSettings() {
  return (
    <DeskPage>
      <PageHead title="Ustawienia" />
      <View style={st.grid}>
        <View style={st.row}>
          <ServerCard />
          <UserCardSection />
        </View>
        <PaletteCard />
        <DataCard />
      </View>
    </DeskPage>
  );
}

function Card({ title, children, style }: { title: string; children: ReactNode; style?: object }) {
  const c = useDesk();
  return (
    <View style={[st.card, { borderColor: c.line, backgroundColor: c.panel }, style]}>
      <SectionTitle title={title} style={{ marginBottom: 4 }} />
      {children}
    </View>
  );
}

function ServerCard() {
  const c = useDesk();
  const qc = useQueryClient();
  const { settings, update } = useSettings();
  const info = useServerInfo(settings.serverUrl);
  const [address, setAddress] = useState(settings.serverUrl ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function connect() {
    const url = normalizeServerUrl(address);
    if (!url) {
      setError('Niepoprawny adres.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiRequest<ServerInfo>(url, '/api/server', { timeoutMs: 5_000 });
      setAddress(url);
      update({ serverUrl: url });
      qc.clear();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Serwer" style={{ flex: 1 }}>
      <View style={st.srv}>
        <View style={[st.dot, { backgroundColor: info.isError ? c.alert : c.good }]} />
        <Txt bold size={18}>{info.data ? info.data.name : info.isError ? 'brak połączenia' : '…'}</Txt>
        {info.data ? <Txt size={14} color={c.muted}>{`wersja ${info.data.version}`}</Txt> : null}
      </View>
      <View style={st.inline}>
        <Input value={address} onChangeText={setAddress} onSubmitEditing={connect} placeholder="adres serwera" autoCapitalize="none" accessibilityLabel="Adres serwera" style={{ flex: 1 }} />
        <Btn label="Połącz" icon="server" onPress={connect} busy={busy} />
      </View>
      {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
    </Card>
  );
}

function UserCardSection() {
  const { settings } = useSettings();
  const me = useMe();
  return (
    <Card title="Użytkownik" style={{ flex: 1 }}>
      {settings.username ? (
        <UserCard username={settings.username} level={me.data?.level} points={me.data?.points} />
      ) : (
        <Empty text="Brak użytkownika." />
      )}
      <Btn ghost icon="swap" label={settings.username ? 'Zmień użytkownika' : 'Wybierz użytkownika'} href="/start" style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

/** Natywny wybór koloru przeglądarki, niewidoczny nad próbką (tylko www). */
function ColorInput({ value, label, onChange }: { value: string; label: string; onChange: (hex: string) => void }) {
  if (Platform.OS !== 'web') return null;
  return createElement('input', {
    type: 'color',
    value: value.toLowerCase(),
    'aria-label': label,
    onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value.toUpperCase()),
    style: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0 },
  });
}

const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

function PaletteCard() {
  const c = useDesk();
  const { settings, update } = useSettings();
  const { preset, custom } = settings.deskPalette;
  const [paste, setPaste] = useState('');
  const [error, setError] = useState<string | null>(null);
  const now = c.palette;

  /** Zapis tylko kolorów różnych od wybranego zestawu. */
  const save = (nextPreset: PresetId, colors: Partial<PaletteColors>) => {
    const base: PaletteColors = PRESETS[nextPreset].colors;
    const diff: Partial<PaletteColors> = {};
    for (const slot of PALETTE_SLOTS) {
      const v = colors[slot];
      if (v && v.toUpperCase() !== base[slot].toUpperCase()) diff[slot] = v.toUpperCase();
    }
    update({ deskPalette: { preset: nextPreset, custom: diff } });
  };

  const setSlot = (slot: PaletteSlot, hex: string) => {
    if (isHex(hex)) save(preset, { ...custom, [slot]: hex });
  };

  const applyPaste = () => {
    const codes = paste.match(/#?[0-9a-f]{6}\b/gi) ?? [];
    if (codes.length !== PALETTE_SLOTS.length) {
      setError(`Podaj ${PALETTE_SLOTS.length} kolorów w formacie #RRGGBB.`);
      return;
    }
    const colors: Partial<PaletteColors> = {};
    PALETTE_SLOTS.forEach((slot, i) => {
      colors[slot] = `#${codes[i].replace('#', '')}`;
    });
    setError(null);
    setPaste('');
    save(preset, colors);
  };

  return (
    <Card title="Paleta">
      <View style={st.presets}>
        {PRESET_IDS.map((id) => {
          const on = preset === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => save(id, custom)}
              style={({ hovered }: { hovered?: boolean }) => [st.preset, { borderColor: on ? c.text : c.accentLine, backgroundColor: hovered ? c.accentSoft : 'transparent' }]}>
              <Txt bold caps size={14} color={c.accent}>{PRESETS[id].label}</Txt>
            </Pressable>
          );
        })}
        <Btn ghost icon="refresh" label="Domyślna" disabled={Object.keys(custom).length === 0} onPress={() => update({ deskPalette: { preset, custom: {} } })} />
      </View>
      <View style={st.swatches}>
        {PALETTE_SLOTS.map((slot) => (
          <View key={slot} style={[st.swatch, { borderColor: c.line, backgroundColor: c.bg }]}>
            <View style={[st.sample, { borderColor: c.line2 }]}>
              <View style={{ flex: 1, backgroundColor: now[slot] }} />
              <ColorInput value={now[slot]} label={SLOT_LABELS[slot]} onChange={(hex) => setSlot(slot, hex)} />
            </View>
            <Txt bold size={15}>{SLOT_LABELS[slot]}</Txt>
            <Txt size={13} color={c.muted}>{now[slot].toUpperCase()}</Txt>
          </View>
        ))}
      </View>
      <View style={st.inline}>
        <Input
          value={paste}
          onChangeText={setPaste}
          onSubmitEditing={applyPaste}
          placeholder={PALETTE_SLOTS.map((slot) => now[slot].toUpperCase()).join(' ')}
          autoCapitalize="none"
          accessibilityLabel="Osiem kolorów"
          style={{ flex: 1 }}
        />
        <Btn label="Wklej" onPress={applyPaste} />
      </View>
      {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
    </Card>
  );
}

function DataCard() {
  const c = useDesk();
  const { settings, update } = useSettings();
  return (
    <Card title="Pobrane dane">
      {OFFLINE_SUPPORTED ? <Packs /> : <Empty text="Na komputerze pobieranie danych jest niedostępne." />}
      {OFFLINE_SUPPORTED || settings.offline ? (
        <View style={st.srv}>
          <Icon name="server" size={18} color={settings.offline ? c.alert : c.good} />
          <Txt size={16}>{settings.offline ? 'Tryb offline' : 'Tryb online'}</Txt>
          <Btn ghost label={settings.offline ? 'Przejdź online' : 'Przejdź offline'} onPress={() => update({ offline: !settings.offline })} />
        </View>
      ) : null}
    </Card>
  );
}

function Packs() {
  const c = useDesk();
  const { settings } = useSettings();
  const status = useOfflineStatus();
  const sync = useSyncPackage();
  const remove = useRemovePackage();
  const [error, setError] = useState<string | null>(null);
  const busy = sync.isPending || remove.isPending;
  const canDownload = !settings.offline && !!settings.serverUrl && !busy;

  const run = (p: Promise<unknown>) => {
    setError(null);
    p.catch((e) => setError(describeError(e)));
  };

  const pack = (name: PackageName, title: string, icon: IconName, state: PackageState | null) => (
    <View key={name} style={[st.pack, { borderColor: state ? c.goodSoft : c.line, backgroundColor: c.bg }]}>
      <View style={st.srv}>
        <Icon name={icon} size={26} color={c.content} />
        <View style={{ flexShrink: 1 }}>
          <Txt bold size={17}>{title}</Txt>
          {state ? <Txt size={14} color={c.muted}>{`${countsLabel(state)} · ${formatBytes(state.bytes)}`}</Txt> : null}
        </View>
      </View>
      {state ? (
        <Txt size={15} color={c.good}>{`pobrane ${formatSyncDate(state.syncedAt)}`}</Txt>
      ) : (
        <Txt size={15} color={c.muted}>nie pobrano</Txt>
      )}
      <View style={st.inline}>
        <Btn
          icon={state ? 'refresh' : 'download'}
          label={state ? 'Aktualizuj' : 'Pobierz'}
          disabled={!canDownload}
          busy={sync.isPending && sync.variables?.name === name}
          onPress={() => run(sync.mutateAsync({ name, withImages: name === 'catalog' ? (state?.withImages ?? false) : false }))}
          style={{ flex: 1 }}
        />
        {state ? <Btn ghost icon="trash" label="Usuń" disabled={busy} onPress={() => run(remove.mutateAsync(name))} style={{ flex: 1 }} /> : null}
      </View>
    </View>
  );

  if (status.isPending) return <Empty text="…" />;
  if (status.isError) return <Txt size={15} color={c.alert}>{describeError(status.error)}</Txt>;
  return (
    <View style={{ gap: 12 }}>
      <View style={st.packs}>
        {pack('catalog', 'Baza komponentów i urządzeń', 'catalog', status.data.catalog)}
        {pack('instructions', 'Instrukcje', 'crafting', status.data.instructions)}
      </View>
      {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { gap: 20 },
  row: { flexDirection: 'row', gap: 20, alignItems: 'stretch' },
  card: { borderWidth: 1, padding: 24, gap: 16 },
  srv: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  inline: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  presets: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  preset: { paddingVertical: 11, paddingHorizontal: 16, borderWidth: 1 },
  swatches: { flexDirection: 'row', gap: 10 },
  swatch: { flex: 1, borderWidth: 1, padding: 10, gap: 4 },
  sample: { height: 64, borderWidth: 1, padding: 3, marginBottom: 6 },
  packs: { flexDirection: 'row', gap: 20 },
  pack: { flex: 1, borderWidth: 1, padding: 20, gap: 12 },
});
