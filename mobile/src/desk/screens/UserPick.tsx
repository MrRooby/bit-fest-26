/**
 * Wybór użytkownika na PC (atrapa: `userPickView()`): użytkownicy serwera i nowy użytkownik.
 * Trasa /start leży poza grupą (main), więc ekran sam zakłada powłokę PC.
 * Bez logowania: wybrany nick idzie w nagłówku `X-User`.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { apiRequest, describeError } from '@/api/client';
import type { Me } from '@/api/types';
import { useUsers } from '@/features/market/api';
import { useSettings } from '@/settings/SettingsProvider';

import { DeskPage } from '../shell/DeskPage';
import { DeskShell } from '../shell/DeskShell';
import { useServerInfo } from '../shell/ServerPop';
import { DeskStateProvider } from '../state';
import { useDesk } from '../theme/useDesk';
import { Avatar, Btn, Crumbs, Empty, Field, Icon, Input, PageHead, QueryGate, SectionTitle, Txt } from '../ui/kit';

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,50}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function DeskUserPick() {
  return (
    <DeskStateProvider>
      <DeskShell>
        <UserPick />
      </DeskShell>
    </DeskStateProvider>
  );
}

function UserPick() {
  const c = useDesk();
  const router = useRouter();
  const qc = useQueryClient();
  const { settings, update } = useSettings();
  const server = useServerInfo(settings.serverUrl);
  const users = useUsers();
  const sorted = useMemo(() => [...(users.data?.items ?? [])].sort((a, b) => b.points - a.points), [users.data]);

  const [nick, setNick] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function choose(username: string) {
    update({ username });
    qc.clear();
    router.replace('/profile');
  }

  async function create() {
    const username = nick.trim();
    const mail = email.trim();
    if (!USERNAME_PATTERN.test(username)) {
      setError('Nick: 3–50 znaków, litery, cyfry, kropka, myślnik, podkreślenie.');
      return;
    }
    if (username.toLowerCase() === 'me') {
      setError('Ten nick jest zarezerwowany.');
      return;
    }
    if (!EMAIL_PATTERN.test(mail)) {
      setError('Podaj poprawny e-mail.');
      return;
    }
    if (!settings.serverUrl) return;
    setBusy(true);
    setError(null);
    try {
      const me = await apiRequest<Me>(settings.serverUrl, '/api/users', { method: 'POST', json: { username, email: mail } });
      choose(me.username);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DeskPage>
      <Crumbs items={[{ label: 'Ustawienia', href: '/settings' }, { label: 'Użytkownik' }]} />
      <PageHead title="Kto pracuje?">
        <View style={{ flex: 1 }} />
        <Txt size={15} color={c.muted}>{[server.data?.name, settings.serverUrl].filter(Boolean).join(' · ')}</Txt>
      </PageHead>
      <View style={st.cols}>
        <View style={{ flex: 1 }}>
          <SectionTitle title="Użytkownicy serwera" />
          <QueryGate loading={users.isPending} error={users.error}>
            {sorted.length ? (
              <View style={st.picks}>
                {sorted.map((u) => {
                  const on = u.username === settings.username;
                  return (
                    <Pressable
                      key={u.username}
                      accessibilityRole="button"
                      accessibilityLabel={u.username}
                      onPress={() => choose(u.username)}
                      style={({ hovered }: { hovered?: boolean }) => [
                        st.pick,
                        { borderColor: on ? c.accent : hovered ? c.contentLine : c.line, backgroundColor: on ? c.accentSoft : c.panel },
                      ]}>
                      <Avatar name={u.username} size={50} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Txt bold size={18} numberOfLines={1}>{u.username}</Txt>
                        <Txt size={14} color={c.muted}>{`Poziom ${u.level} · ${u.points} pkt`}</Txt>
                      </View>
                      {on ? <Icon name="check" size={22} color={c.accent} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Empty text="Brak użytkowników." />
            )}
          </QueryGate>
        </View>
        <View style={st.side}>
          <SectionTitle title="Nowy użytkownik" />
          <View style={[st.form, { borderColor: error ? c.alert : c.line, backgroundColor: c.panel }]}>
            <Field label="Nick">
              <Input value={nick} onChangeText={setNick} placeholder="np. lutownik_z_piwnicy" autoCapitalize="none" autoCorrect={false} maxLength={50} />
            </Field>
            <Field label="E-mail">
              <Input value={email} onChangeText={setEmail} onSubmitEditing={create} placeholder="adres@domena.pl" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
            </Field>
            {error ? <Txt size={14} color={c.alert}>{error}</Txt> : null}
            <Btn big icon="plus" label="Utwórz i wybierz" onPress={create} busy={busy} />
          </View>
        </View>
      </View>
    </DeskPage>
  );
}

const st = StyleSheet.create({
  cols: { flexDirection: 'row', gap: 28, alignItems: 'flex-start' },
  side: { width: 380 },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pick: { flexBasis: '31%', flexGrow: 1, maxWidth: '33.3%', flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderWidth: 1 },
  form: { borderWidth: 1, padding: 28, gap: 20 },
});
