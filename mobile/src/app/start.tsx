/**
 * Start (GUI.md 2): wybór lub utworzenie użytkownika na stałym serwerze. Bez logowania w MVP: nick idzie w `X-User`.
 */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiRequest, describeError } from '@/api/client';
import type { Me, Page, ServerInfo, UserSummary } from '@/api/types';
import { FIXED_SERVER_URL } from '@/settings/settings';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { Screen } from '@/ui/Screen';
import { DeskUserPick } from '@/desk/screens/UserPick';
import { useWideLayout } from '@/navigation/useWideLayout';

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,50}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SERVER_TIMEOUT_MS = 5_000;

function PhoneStartScreen() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { settings, update } = useSettings();

  const serverUrl = settings.serverUrl ?? FIXED_SERVER_URL;

  const serverInfo = useQuery({
    queryKey: ['start', 'server', serverUrl],
    queryFn: () => apiRequest<ServerInfo>(serverUrl, '/api/server', { timeoutMs: SERVER_TIMEOUT_MS }),
    enabled: true,
  });

  const users = useQuery({
    queryKey: ['start', 'users', serverUrl],
    queryFn: () => apiRequest<Page<UserSummary>>(serverUrl, '/api/users', { query: { limit: 200 } }),
    enabled: true,
  });

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  function choose(username: string) {
    update({ serverUrl, username });
    router.replace('/');
  }

  async function createUser() {
    const username = newName.trim();
    const email = newEmail.trim();
    if (!USERNAME_PATTERN.test(username)) {
      setCreateError('Nick: 3–50 znaków, litery, cyfry, kropka, myślnik, podkreślenie.');
      return;
    }
    if (username.toLowerCase() === 'me') {
      setCreateError('Ten nick jest zarezerwowany.');
      return;
    }
    if (!EMAIL_PATTERN.test(email)) {
      setCreateError('Podaj poprawny e-mail.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const me = await apiRequest<Me>(serverUrl, '/api/users', { method: 'POST', json: { username, email } });
      choose(me.username);
    } catch (error) {
      setCreateError(describeError(error));
    } finally {
      setCreating(false);
    }
  }

  const info = serverInfo.data;
  const configured = !!settings.username;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: colors.bg }]}>
      <Screen>
        <AppText variant="eyebrow" raw>
          BIMITY
        </AppText>
        <Heading title="Wybierz użytkownika" description="Bez hasła: wybierz swój nick albo utwórz nowy." />
        <Card notice>
          <AppText bold raw>
            {info ? info.name : serverUrl}
          </AppText>
          <AppText variant="meta" raw>
            {serverUrl}
            {info ? ` · API ${info.version}` : ''}
          </AppText>
          {serverInfo.isError ? (
            <AppText variant="meta" color={colors.red} raw>
              {describeError(serverInfo.error)}
            </AppText>
          ) : null}
        </Card>

        <AppText variant="h2">Użytkownicy</AppText>
        {users.isPending ? <AppText variant="p">Wczytywanie…</AppText> : null}
        {users.isError ? (
          <Card notice>
            <AppText variant="p" raw>
              {describeError(users.error)}
            </AppText>
            <Button label="Spróbuj ponownie" variant="secondary" onPress={() => users.refetch()} />
          </Card>
        ) : null}
        {users.data && users.data.items.length === 0 ? <AppText variant="p">Brak użytkowników.</AppText> : null}
        {users.data?.items.map((user) => (
          <Card
            key={user.username}
            onPress={() => choose(user.username)}
            highlighted={user.username === settings.username}
            accessibilityLabel={user.username}
          >
            <AppText variant="title" raw>
              {user.username}
            </AppText>
            <AppText variant="meta">
              {`Poziom ${user.level} · ${user.points} pkt`}
            </AppText>
          </Card>
        ))}

        <AppText variant="h2">Nowy użytkownik</AppText>
        <Field
          label="Nick"
          value={newName}
          onChangeText={setNewName}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={50}
        />
        <Field
          label="E-mail"
          value={newEmail}
          onChangeText={setNewEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          error={createError}
        />
        <View style={styles.actions}>
          <Button label="Utwórz i wybierz" onPress={createUser} loading={creating} style={styles.flex} />
        </View>
        {configured ? (
          <Button label="Anuluj" variant="muted" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        ) : null}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  actions: { flexDirection: 'row', gap: 7, marginVertical: 13 },
  flex: { flex: 1 },
});

export default function StartScreen() {
  return useWideLayout() ? <DeskUserPick /> : <PhoneStartScreen />;
}
