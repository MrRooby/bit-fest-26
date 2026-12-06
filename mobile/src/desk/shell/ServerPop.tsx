/** Okienko „global server”: nazwa i wersja serwera, zmiana adresu bez ekranu startu. */
import { useQueryClient } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { apiRequest, describeError, normalizeServerUrl } from '@/api/client';
import type { ServerInfo } from '@/api/types';
import { useSettings } from '@/settings/SettingsProvider';

import { DESK, useDesk } from '../theme/useDesk';
import { Btn, Input, Txt } from '../ui/kit';

export function useServerInfo(url: string | null) {
  return useQuery({
    queryKey: ['desk', 'server', url],
    queryFn: () => apiRequest<ServerInfo>(url!, '/api/server', { timeoutMs: 5_000 }),
    enabled: !!url,
    staleTime: 60_000,
    retry: 0,
  });
}

export function ServerPop({ top, onClose }: { top: number; onClose: () => void }) {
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
      update({ serverUrl: url });
      qc.clear();
      onClose();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[st.pop, { top, borderColor: c.accentLine, backgroundColor: c.bg }]}>
      <Txt caps size={13} color={c.content}>Serwer</Txt>
      <View style={st.row}>
        <View style={[st.dot, { backgroundColor: info.isError ? c.alert : c.good }]} />
        <Txt bold size={16}>{info.data ? info.data.name : info.isError ? 'brak połączenia' : '…'}</Txt>
        {info.data ? <Txt size={14} color={c.muted}>{`wersja ${info.data.version}`}</Txt> : null}
      </View>
      <Input value={address} onChangeText={setAddress} onSubmitEditing={connect} placeholder="adres serwera" autoCapitalize="none" />
      {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
      <Btn label="Połącz" icon="server" onPress={connect} busy={busy} />
    </View>
  );
}

const st = StyleSheet.create({
  pop: { position: 'absolute', right: DESK.navWidth + 10, width: 360, padding: 18, gap: 12, borderWidth: 1, zIndex: 50 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, alignSelf: 'center' },
});
