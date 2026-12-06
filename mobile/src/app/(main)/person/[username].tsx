/**
 * Profil innej osoby z projektu (`person()`, GUI.md ekran 20): nick, poziom, punkty, od kiedy,
 * aktywne ogłoszenia i publiczny zapas. Własny nick przekierowuje do „Mój profil”.
 */
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { AppText } from '@/ui/AppText';
import { Heading } from '@/ui/Heading';
import { ItemCard } from '@/ui/ItemCard';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

import { ErrorCard, Loading, LoadMore, NotFoundScreen } from '@/features/catalog/components/StateViews';
import { deviceTitle, sameUser } from '@/features/catalog/logic';
import { usePublicInventory, usePublicProfile } from '@/features/profile/api';
import { formatDay } from '@/features/profile/logic';
import { ListingButton, ProfileCard } from '@/features/profile/ProfileParts';
import { DeskProfile } from '@/desk/screens/Profile';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhonePersonScreen() {
  const params = useLocalSearchParams<{ username: string }>();
  const username = typeof params.username === 'string' && params.username.trim() ? params.username.trim() : null;
  const router = useRouter();
  const t = useT();
  const { settings } = useSettings();
  const profile = usePublicProfile(username);
  const inventory = usePublicInventory(username);

  if (username && sameUser(username, settings.username)) return <Redirect href="/profile" />;
  if (!username) return <NotFoundScreen />;
  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Profil osoby" />
        <OfflineNotice />
      </Screen>
    );
  }

  const person = profile.data;
  const items = inventory.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Screen
      refreshing={profile.isRefetching || inventory.isRefetching}
      onRefresh={() => {
        profile.refetch();
        inventory.refetch();
      }}
    >
      <Heading title="Profil osoby" />
      {profile.isPending ? <Loading /> : null}
      {profile.isError ? <ErrorCard error={profile.error} onRetry={() => profile.refetch()} /> : null}
      {person ? (
        <>
          <ProfileCard
            username={person.username}
            avatarUrl={person.avatar_url}
            level={person.level}
            points={person.points}
            details={[`${t('Konto od')}: ${formatDay(person.created_at)}`]}
          />

          <AppText variant="h2" accessibilityRole="header">
            Ogłoszenia tej osoby
          </AppText>
          {person.listings.length === 0 ? <AppText variant="p">Brak ogłoszeń.</AppText> : null}
          {person.listings.map((listing) => (
            <ListingButton key={listing.id} listing={listing} onPress={() => router.push(`/listing/${listing.id}`)} />
          ))}

          <AppText variant="h2" accessibilityRole="header">
            Publiczny asortyment
          </AppText>
          {inventory.isPending ? <Loading /> : null}
          {inventory.isError ? <ErrorCard error={inventory.error} onRetry={() => inventory.refetch()} /> : null}
          {inventory.data && items.length === 0 ? <AppText variant="p">Brak publicznych pozycji.</AppText> : null}
          {items.map((item) =>
            item.component ? (
              <ItemCard
                key={item.id}
                noImage
                title={item.component.name}
                meta={`${item.component.part_number} · ${t('Ilość')}: ${item.quantity}`}
                onPress={() => router.push(`/component/${item.component!.id}`)}
              />
            ) : item.device ? (
              <ItemCard
                key={item.id}
                noImage
                title={deviceTitle(item.device)}
                meta={`${t('Ilość')}: ${item.quantity}`}
                onPress={() => router.push(`/device/${item.device!.id}`)}
              />
            ) : null,
          )}
          {inventory.hasNextPage ? (
            <LoadMore onPress={() => inventory.fetchNextPage()} loading={inventory.isFetchingNextPage} />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

export default function PersonScreen() {
  const params = useLocalSearchParams<{ username: string }>();
  const wide = useWideLayout();
  return wide ? <DeskProfile username={params.username ?? null} /> : <PhonePersonScreen />;
}
