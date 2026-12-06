/**
 * Mój profil (`profile()`): zwarty nagłówek tożsamości, wyeksponowany Ranking z pozycją użytkownika,
 * zwinięte domyślnie szczegóły (poziom, punkty, konto i historia punktów) oraz aktywne ogłoszenia.
 * Backend nie filtruje instrukcji po autorze, więc sekcji „Moje instrukcje” nie ma.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Me } from '@/api/types';
import { useT } from '@/i18n/useT';
import { deletePhoto, pickFromGallery, uploadImage, type ApiError as CameraApiError } from '@/modules/camera';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { Tag } from '@/ui/Tag';
import { useToast } from '@/ui/Toast';
import { UserAvatar } from '@/ui/UserAvatar';

import { ErrorCard, Loading, LoadMore } from '@/features/catalog/components/StateViews';
import { marketKeys } from '@/features/market/api';
import { profileKeys, useLeaderboard, useMe, usePointHistory, usePublicProfile } from '@/features/profile/api';
import { formatDay, formatNumber, isMe, levelLabel, levelPointsLine, pointEventLine } from '@/features/profile/logic';
import { CollapsibleSection, ListingButton, ListLine, ProfileCard } from '@/features/profile/ProfileParts';
import { DeskProfile } from '@/desk/screens/Profile';
import { useWideLayout } from '@/navigation/useWideLayout';

function ProfileDetailsSection({ user }: { user: Me }) {
  const t = useT();
  const points = usePointHistory();
  const events = points.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <Tag label={levelLabel(user.level)} />
      <AppText variant="p" style={styles.levelLine}>
        {levelPointsLine({ level: user.level, points: user.points })}
      </AppText>
      <ListLine raw>{`${t('Email')}: ${user.email}`}</ListLine>
      <ListLine raw>{`${t('Konto od')}: ${formatDay(user.created_at)}`}</ListLine>
      <AppText variant="h3" style={styles.historyHeading}>
        Historia punktów
      </AppText>
      {points.isPending ? <Loading /> : null}
      {points.isError ? <ErrorCard error={points.error} onRetry={() => points.refetch()} /> : null}
      {points.data && events.length === 0 ? <AppText variant="p">Brak punktów.</AppText> : null}
      {events.map((event, index) => (
        <ListLine key={event.id} last={index === events.length - 1 && !points.hasNextPage}>
          {pointEventLine(event)}
        </ListLine>
      ))}
      {points.hasNextPage ? (
        <LoadMore onPress={() => points.fetchNextPage()} loading={points.isFetchingNextPage} />
      ) : null}
    </>
  );
}

function uploadErrorText(error: CameraApiError): string {
  if (error.message) return error.message;
  switch (error.kind) {
    case 'too_large':
      return 'Zdjęcie jest za duże.';
    case 'unsupported':
      return 'Nieobsługiwany format zdjęcia.';
    case 'timeout':
      return 'Przekroczono czas wysyłania zdjęcia.';
    case 'network':
    case 'no_server':
      return 'Brak połączenia z serwerem.';
    case 'unauthorized':
      return 'Najpierw wybierz użytkownika.';
    default:
      return 'Nie udało się wysłać zdjęcia.';
  }
}

function PhoneProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useT();
  const toast = useToast();
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const me = useMe();
  const board = useLeaderboard();
  const profile = usePublicProfile(settings.username);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  async function changeAvatar(currentUser: Me) {
    if (uploadingAvatar) return;
    const res = await pickFromGallery({ bucket: 'pending_uploads' });
    if (res.kind !== 'ok') {
      if (res.kind === 'error') {
        toast.show(res.message || t('Nie udało się wybrać zdjęcia.'), { tone: 'error', raw: true });
      }
      return;
    }
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadImage(res.photo, 'user', currentUser.id);
      if (uploaded.ok) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: profileKeys.all }),
          queryClient.invalidateQueries({ queryKey: marketKeys.users }),
          queryClient.invalidateQueries({ queryKey: ['users'] }),
          queryClient.invalidateQueries({ queryKey: ['images'] }),
        ]);
        toast.show('Zdjęcie profilowe zostało zaktualizowane.');
      } else {
        toast.show(uploadErrorText(uploaded.error), { tone: 'error', raw: true });
      }
    } finally {
      deletePhoto(res.photo.uri);
      setUploadingAvatar(false);
    }
  }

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
              onPress={() => router.push('/start')}
              style={styles.top}
            />
          </Card>
        )}
      </Screen>
    );
  }

  const user = me.data;
  const entries = board.data?.pages.flatMap((page) => page.items) ?? [];
  const myRank = entries.find((entry) => isMe(entry, settings.username));
  const topEntries = entries.slice(0, 5);
  const listings = profile.data?.listings ?? [];

  return (
    <Screen
      refreshing={me.isRefetching || board.isRefetching || profile.isRefetching}
      onRefresh={() => {
        me.refetch();
        board.refetch();
        profile.refetch();
        void queryClient.invalidateQueries({ queryKey: profileKeys.points(settings.username) });
      }}
    >
      <Heading title="Mój profil" />
      {me.isPending ? <Loading /> : null}
      {me.isError ? <ErrorCard error={me.error} onRetry={() => me.refetch()} /> : null}
      {user ? (
        <ProfileCard
          username={user.username}
          avatarUrl={user.avatar_url}
          onEditAvatar={() => void changeAvatar(user)}
          uploadingAvatar={uploadingAvatar}
        />
      ) : null}

      <View style={styles.sectionHeader}>
        <AppText variant="h2" accessibilityRole="header" style={styles.sectionHeading}>
          Ranking
        </AppText>
        {myRank ? (
          <AppText raw bold color={colors.accent} style={styles.rankBadge}>
            {`#${myRank.position} · ${formatNumber(myRank.points)} ${t('pkt')}`}
          </AppText>
        ) : null}
      </View>
      {board.isPending ? <Loading /> : null}
      {board.isError ? <ErrorCard error={board.error} onRetry={() => board.refetch()} /> : null}
      {topEntries.length > 0 ? (
        <Card style={styles.rankCard}>
          {topEntries.map((entry, index) => {
            const mine = isMe(entry, settings.username);
            return (
              <Pressable
                key={entry.username}
                accessibilityRole="button"
                accessibilityLabel={entry.username}
                onPress={() =>
                  router.push(mine ? '/leaderboard' : { pathname: '/person/[username]', params: { username: entry.username } })
                }
                style={({ pressed }) => [
                  styles.rankRow,
                  index < topEntries.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line },
                  mine && { backgroundColor: colors.highlight, borderLeftWidth: 3, borderLeftColor: colors.accent },
                  pressed && { backgroundColor: colors.panel2 },
                ]}
              >
                <AppText raw bold color={colors.accent} style={styles.rankPos}>
                  {`#${entry.position}`}
                </AppText>
                <UserAvatar username={entry.username} avatarUrl={entry.avatar_url} size={28} />
                <AppText raw bold={mine} color={mine ? colors.accent : colors.text} numberOfLines={1} style={styles.rankName}>
                  {entry.username}
                </AppText>
                <AppText raw style={styles.rankPoints}>
                  {`${formatNumber(entry.points)} ${t('pkt')}`}
                </AppText>
              </Pressable>
            );
          })}
        </Card>
      ) : board.data ? (
        <AppText variant="p">Brak użytkowników.</AppText>
      ) : null}
      <Button label="Cały ranking" icon={Trophy} variant="secondary" onPress={() => router.push('/leaderboard')} style={styles.rankBtn} />

      {user ? (
        <CollapsibleSection title="Poziom, punkty i szczegóły">
          <ProfileDetailsSection user={user} />
        </CollapsibleSection>
      ) : null}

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
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 18, marginBottom: 8 },
  sectionHeading: { marginTop: 0, marginBottom: 0 },
  rankBadge: { fontSize: 12 },
  rankCard: { paddingVertical: 0, paddingHorizontal: 0 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, minHeight: 44 },
  rankPos: { width: 34, fontSize: 12 },
  rankName: { flex: 1, minWidth: 0, fontSize: 12 },
  rankPoints: { fontSize: 11 },
  rankBtn: { marginBottom: 6 },
  levelLine: { marginTop: 6, marginBottom: 6 },
  historyHeading: { marginTop: 14, marginBottom: 4 },
});

export default function ProfileScreen() {
  const { settings } = useSettings();
  const wide = useWideLayout();
  return wide ? <DeskProfile username={settings.username} /> : <PhoneProfileScreen />;
}
