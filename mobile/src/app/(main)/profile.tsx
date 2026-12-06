/**
 * Mój profil z projektu (`profile()`, profile.png, GUI.md ekran 19): karta z awatarem, nickiem,
 * e-mailem, poziomem i punktami, historia punktów, moje aktywne ogłoszenia i przejście do rankingu.
 * Backend nie filtruje instrukcji po autorze, więc sekcji „Moje instrukcje” nie ma.
 */
import { useRouter } from 'expo-router';
import { Trophy } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

import { ErrorCard, Loading, LoadMore } from '@/features/catalog/components/StateViews';
import { useMe, usePointHistory, usePublicProfile } from '@/features/profile/api';
import { formatDay, pointEventLine } from '@/features/profile/logic';
import { ListingButton, ListLine, ProfileCard } from '@/features/profile/ProfileParts';
import { DeskProfile } from '@/desk/screens/Profile';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneProfileScreen() {
  const router = useRouter();
  const t = useT();
  const { settings } = useSettings();
  const me = useMe();
  const points = usePointHistory();
  const profile = usePublicProfile(settings.username);

  if (settings.offline || !settings.username) {
    return (
      <Screen>
        <Heading title="Mój profil" />
        {settings.offline ? (
          <OfflineNotice />
        ) : (
          <Card notice>
            <AppText variant="p" style={styles.flat}>
              Wybierz użytkownika, żeby zobaczyć profil.
            </AppText>
            <Button
              label="Wybierz użytkownika"
              variant="secondary"
              onPress={() => router.push({ pathname: '/start', params: { krok: 'uzytkownik' } })}
              style={styles.top}
            />
          </Card>
        )}
      </Screen>
    );
  }

  const user = me.data;
  const events = points.data?.pages.flatMap((page) => page.items) ?? [];
  const listings = profile.data?.listings ?? [];

  return (
    <Screen
      refreshing={me.isRefetching || points.isRefetching || profile.isRefetching}
      onRefresh={() => {
        me.refetch();
        points.refetch();
        profile.refetch();
      }}
    >
      <Heading title="Mój profil" />
      {me.isPending ? <Loading /> : null}
      {me.isError ? <ErrorCard error={me.error} onRetry={() => me.refetch()} /> : null}
      {user ? (
        <ProfileCard
          username={user.username}
          level={user.level}
          points={user.points}
          details={[`${t('Email')}: ${user.email}`, `${t('Konto od')}: ${formatDay(user.created_at)}`]}
        >
          {points.isError ? <ErrorCard error={points.error} onRetry={() => points.refetch()} /> : null}
          {points.data && events.length === 0 ? <AppText variant="p">Brak punktów.</AppText> : null}
          {events.map((event) => (
            <ListLine key={event.id}>{pointEventLine(event)}</ListLine>
          ))}
          {points.hasNextPage ? (
            <LoadMore onPress={() => points.fetchNextPage()} loading={points.isFetchingNextPage} />
          ) : null}
        </ProfileCard>
      ) : null}

      <Button label="Ranking" icon={Trophy} variant="secondary" onPress={() => router.push('/leaderboard')} />

      <AppText variant="h2" accessibilityRole="header">
        Moje ogłoszenia
      </AppText>
      {profile.isPending ? <Loading /> : null}
      {profile.isError ? <ErrorCard error={profile.error} onRetry={() => profile.refetch()} /> : null}
      {profile.data && listings.length === 0 ? <AppText variant="p">Brak ogłoszeń.</AppText> : null}
      {listings.map((listing) => (
        <ListingButton key={listing.id} listing={listing} onPress={() => router.push(`/listing/${listing.id}`)} />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flat: { marginVertical: 0 },
  top: { marginTop: 12 },
});

export default function ProfileScreen() {
  const { settings } = useSettings();
  const wide = useWideLayout();
  return wide ? <DeskProfile username={settings.username} /> : <PhoneProfileScreen />;
}
