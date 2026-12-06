/**
 * Szczegóły ogłoszenia (GUI.md ekran 16, projekt `listingDetail()`): zdjęcia z atrybucją, typ,
 * opis, cena z medianą przedmiotu, lokalizacja, usterki, wystawiający, przedmiot w katalogu.
 * Pod typem i rangą „Automatyczna wycena AI Kaczki”, w ich linii po prawej łapki w górę / w dół.
 * Dla innych: „Napisz” na całą szerokość. Dla autora: edycja, sprzedaż/oddanie, usterki, na dole „Usuń ogłoszenie”.
 * Przy „szukam” nie ma wyceny.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ThumbsDown, ThumbsUp, X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useT } from '@/i18n/useT';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Field } from '@/ui/Field';
import { Heading } from '@/ui/Heading';
import { IconButton } from '@/ui/IconButton';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { Tag } from '@/ui/Tag';
import { useToast } from '@/ui/Toast';
import { TrustBadge } from '@/ui/TrustBadge';

import { useAddFault, useCloseListing, useDeleteFault, useListing, useVoteListing } from '@/features/market/api';
import { ListingPhotos } from '@/features/market/components/ListingPhotos';
import { ListingValuation } from '@/features/market/components/ListingValuation';
import { ErrorCard, Loading } from '@/features/market/components/QueryState';
import {
  LISTING_STATUS_LABELS,
  LISTING_TYPE_LABELS,
  canMarkSold,
  formatCoordinates,
  formatDate,
  formatPrice,
  idParam,
  listingPriceLabel,
  listingStatus,
  medianLabel,
  soldActionLabel,
  splitDuckValuation,
} from '@/features/market/logic';
import type { ListingDetail } from '@/features/market/types';
import { ListingMap } from '@/features/market/map/ListingMap';
import { useListingUploads } from '@/features/market/useListingUploads';
import { DeskListing } from '@/desk/screens/Listing';
import { useWideLayout } from '@/navigation/useWideLayout';

function Line({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.listline, { borderBottomColor: colors.line }]}>
      <AppText style={styles.lineText}>
        {`${label}: `}
        {children}
      </AppText>
    </View>
  );
}

function Value({ children }: { children: string }) {
  return (
    <AppText raw bold style={styles.lineText}>
      {children}
    </AppText>
  );
}

function Faults({ listing, isAuthor }: { listing: ListingDetail; isAuthor: boolean }) {
  const { colors } = useAppTheme();
  const t = useT();
  const toast = useToast();
  const addFault = useAddFault();
  const deleteFault = useDeleteFault();
  const [text, setText] = useState('');
  const editable = isAuthor && !listing.sold_at;

  async function add() {
    const description = text.trim();
    if (!description) return;
    try {
      await addFault.mutateAsync({ listingId: listing.id, description });
      setText('');
    } catch (error) {
      toast.show(describeError(error));
    }
  }

  async function remove(faultId: number) {
    try {
      await deleteFault.mutateAsync(faultId);
    } catch (error) {
      toast.show(describeError(error));
    }
  }

  return (
    <View style={[styles.listline, { borderBottomColor: colors.line }]}>
      <AppText style={styles.lineText}>
        {'Usterki: '}
        {listing.faults.length ? null : <Value>{t('Brak zgłoszonych')}</Value>}
      </AppText>
      {listing.faults.map((fault) => (
        <View key={fault.id} style={styles.faultRow}>
          <AppText raw style={[styles.lineText, styles.flex]}>
            {`– ${fault.description}`}
          </AppText>
          {editable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Usuń usterkę')}
              hitSlop={8}
              disabled={deleteFault.isPending}
              onPress={() => void remove(fault.id)}
            >
              <X size={16} color={colors.red} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {editable ? (
        <View style={styles.addFault}>
          <View style={styles.flex}>
            <Field value={text} onChangeText={setText} placeholder="Nowa usterka" onSubmitEditing={() => void add()} />
          </View>
          <Button
            label="Dodaj"
            variant="secondary"
            onPress={() => void add()}
            loading={addFault.isPending}
            disabled={!text.trim()}
          />
        </View>
      ) : null}
    </View>
  );
}

function ListingView({ listing }: { listing: ListingDetail }) {
  const { colors } = useAppTheme();
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const { settings } = useSettings();
  const vote = useVoteListing();
  const close = useCloseListing();
  const uploads = useListingUploads(listing.id);
  const [confirmClose, setConfirmClose] = useState(false);
  const [thumb, setThumb] = useState<'up' | 'down' | null>(null);

  const isAuthor = listing.seller.username === settings.username;
  const status = listingStatus(listing);
  const open = status === 'active';

  /** Łapka w górę to głos zaufania (`/api/votes`, przełącznik); łapka w dół zostaje lokalnie. */
  async function toggleVote(): Promise<boolean | null> {
    try {
      const result = await vote.mutateAsync(listing.id);
      if (result.voted) toast.show(`Potwierdzono ogłoszenie (+${result.weight} pkt zaufania).`);
      return result.voted;
    } catch (error) {
      toast.show(describeError(error));
      return null;
    }
  }

  async function onThumbUp() {
    const voted = await toggleVote();
    if (voted !== null) setThumb(voted ? 'up' : null);
  }

  async function onThumbDown() {
    if (thumb === 'up') {
      const voted = await toggleVote();
      if (voted !== null) setThumb(voted ? 'up' : 'down');
      return;
    }
    setThumb(thumb === 'down' ? null : 'down');
  }

  async function onClose() {
    try {
      await close.mutateAsync(listing.id);
      setConfirmClose(false);
      toast.show('Ogłoszenie usunięte.');
      if (router.canGoBack()) router.back();
    } catch (error) {
      toast.show(describeError(error));
    }
  }

  const id = String(listing.id);
  const { valuation, rest: description } = splitDuckValuation(listing.description);

  return (
    <>
      <Heading title={listing.title} raw />
      <View style={styles.tagsLine}>
        <View style={styles.tags}>
          <Tag label={LISTING_TYPE_LABELS[listing.type]} />
          <TrustBadge rank={listing.trust_rank} points={listing.trust_points} />
          {status !== 'active' ? <Tag label={LISTING_STATUS_LABELS[status]} tone="warn" /> : null}
        </View>
        <View style={styles.thumbs}>
          <IconButton
            icon={ThumbsUp}
            label="Łapka w górę"
            tone="green"
            selected={thumb === 'up'}
            disabled={isAuthor || vote.isPending}
            onPress={() => void onThumbUp()}
          />
          <IconButton
            icon={ThumbsDown}
            label="Łapka w dół"
            tone="red"
            selected={thumb === 'down'}
            disabled={isAuthor || vote.isPending}
            onPress={() => void onThumbDown()}
          />
        </View>
      </View>
      {listing.type !== 'seek' ? <ListingValuation item={listing.item} valuation={valuation} /> : null}
      <ListingPhotos key={listing.id} listing={listing} />
      {uploads.pending || uploads.failed ? (
        <AppText variant="meta">
          {uploads.pending
            ? `Wysyłanie zdjęć: ${uploads.pending}`
            : `Nie udało się wysłać zdjęć: ${uploads.failed}`}
        </AppText>
      ) : null}

      <Card>
        {description ? (
          <AppText raw variant="p" style={styles.description}>
            {description}
          </AppText>
        ) : null}
        <Line label="Cena">
          <Value>{t(listingPriceLabel(listing))}</Value>
          {listing.item ? (
            <>
              {' · mediana przedmiotu: '}
              <Value>{medianLabel(listing.medians)}</Value>
            </>
          ) : null}
        </Line>
        <Line label="Lokalizacja">
          <Value>
            {listing.latitude != null && listing.longitude != null
              ? formatCoordinates(listing.latitude, listing.longitude)
              : t('nie podano')}
          </Value>
        </Line>
        <Faults listing={listing} isAuthor={isAuthor} />
        {listing.sold_at ? (
          <Line label={status === 'given' ? 'Oddane' : 'Sprzedane'}>
            <Value>
              {[
                status === 'sold' && listing.sold_price != null ? formatPrice(listing.sold_price) : null,
                listing.buyer_username,
                formatDate(listing.sold_at),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Value>
          </Line>
        ) : null}
        <Line label="Dodano">
          <Value>{formatDate(listing.created_at)}</Value>
        </Line>
      </Card>

      {listing.latitude != null && listing.longitude != null ? (
        <View style={styles.miniMap}>
          <ListingMap
            fill
            points={[
              {
                id: listing.id,
                lat: Number(listing.latitude),
                lng: Number(listing.longitude),
                title: listing.title,
                subtitle: `${t(LISTING_TYPE_LABELS[listing.type])} · ${t(listingPriceLabel(listing))}`,
              },
            ]}
            onOpen={() => {}}
          />
        </View>
      ) : null}

      <Card
        onPress={() => router.push({ pathname: '/person/[username]', params: { username: listing.seller.username } })}
      >
        <View style={styles.linkRow}>
          <AppText style={styles.flex}>
            {'Wystawiający: '}
            <AppText raw bold>
              {listing.seller.username}
            </AppText>
          </AppText>
          <Tag label={`${t('Poziom')} ${listing.seller.level}`} raw />
          <AppText raw color={colors.accent}>
            →
          </AppText>
        </View>
      </Card>

      {listing.item ? (
        <Card
          onPress={() => {
            const item = listing.item!;
            router.push({
              pathname: item.item_type === 'component' ? '/component/[id]' : '/device/[id]',
              params: { id: String(item.id) },
            });
          }}
        >
          <View style={styles.linkRow}>
            <AppText style={styles.flex}>
              {'Przedmiot w katalogu: '}
              <AppText raw bold>
                {listing.item.name}
              </AppText>
            </AppText>
            <AppText raw color={colors.accent}>
              →
            </AppText>
          </View>
        </Card>
      ) : null}

      <View style={styles.actions}>
        {isAuthor ? (
          <>
            {!listing.sold_at ? (
              <Button
                label="Edytuj"
                variant="secondary"
                style={styles.action}
                onPress={() => router.push({ pathname: '/listing/edit', params: { id } })}
              />
            ) : null}
            {canMarkSold(listing) ? (
              <Button
                label={soldActionLabel(listing.type)}
                variant="secondary"
                style={styles.action}
                onPress={() => router.push({ pathname: '/listing/sold', params: { id } })}
              />
            ) : null}
            <Button label="Wiadomości" variant="secondary" style={styles.action} onPress={() => router.push('/community')} />
          </>
        ) : (
          <>
            <Button
              label="Napisz"
              variant="secondary"
              style={styles.fullWidth}
              onPress={() => router.push({ pathname: '/chat/[listingId]', params: { listingId: id } })}
            />
          </>
        )}
      </View>

      {isAuthor && open ? (
        confirmClose ? (
          <Card notice>
            <AppText bold>Usunąć ogłoszenie?</AppText>
            <AppText variant="p">Usunięte ogłoszenie zniknie z Marketu. Nie da się go przywrócić.</AppText>
            <View style={styles.actions}>
              <Button label="Tak, usuń" onPress={() => void onClose()} loading={close.isPending} style={styles.action} />
              <Button label="Anuluj" variant="muted" onPress={() => setConfirmClose(false)} style={styles.action} />
            </View>
          </Card>
        ) : (
          <Button label="Usuń ogłoszenie" variant="secondary" onPress={() => setConfirmClose(true)} style={styles.deleteButton} />
        )
      ) : null}
    </>
  );
}

function PhoneListingScreen() {
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ id: string }>();
  const id = idParam(params.id);
  const listing = useListing(id);

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Ogłoszenie" />
        <OfflineNotice />
      </Screen>
    );
  }

  return (
    <Screen refreshing={listing.isRefetching} onRefresh={() => void listing.refetch()}>
      {id == null ? (
        <>
          <Heading title="Ogłoszenie" />
          <AppText variant="p">Nie znaleziono ogłoszenia.</AppText>
        </>
      ) : listing.isPending ? (
        <Loading />
      ) : listing.isError ? (
        <>
          <Heading title="Ogłoszenie" />
          <ErrorCard error={listing.error} onRetry={() => void listing.refetch()} />
        </>
      ) : (
        <ListingView listing={listing.data} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tagsLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  tags: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  thumbs: { flexDirection: 'row', gap: 7 },
  description: { marginTop: 0 },
  listline: { paddingVertical: 10, borderBottomWidth: 1 },
  lineText: { fontSize: 11 },
  flex: { flex: 1 },
  faultRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  addFault: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 13 },
  action: { flexGrow: 1, flexBasis: 125 },
  fullWidth: { flexBasis: '100%', flexGrow: 1 },
  deleteButton: { marginBottom: 13 },
  miniMap: { height: 170, marginVertical: 10, overflow: 'hidden' },
});

export default function ListingScreen() {
  const params = useLocalSearchParams<{ id: string; with?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskListing id={Number(params.id)} withUser={params.with} /> : <PhoneListingScreen />;
}
