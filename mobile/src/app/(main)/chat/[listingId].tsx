/**
 * Rozmowa przy ogłoszeniu (GUI.md 18a, `conversation()` z projektu). Wystawiający otwiera ją
 * z parametrem `with` (nick rozmówcy), zainteresowany bez niego. Odświeżanie co 4 s.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { ChatAvatar } from '@/features/community/ChatAvatar';
import { ChatBubble } from '@/features/community/ChatBubble';
import { ChatCompose } from '@/features/community/ChatCompose';
import { useChatMessages, useListingRef, useSendMessage, type Message } from '@/features/community/api';
import { LoadState } from '@/features/community/LoadState';
import {
  chatErrorText,
  chatRole,
  cleanText,
  composeBlockReason,
  isMine,
  MESSAGE_MAX,
} from '@/features/community/logic';
import { useKeyboardInset } from '@/features/community/useKeyboardInset';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Heading } from '@/ui/Heading';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';
import { DeskConversations } from '@/desk/screens/Conversations';
import { useWideLayout } from '@/navigation/useWideLayout';

function firstParam(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.trim() ? v : null;
}

function PhoneChatScreen() {
  const params = useLocalSearchParams<{ listingId: string; with?: string }>();
  const listingId = Number(firstParam(params.listingId));
  const withParam = firstParam(params.with);
  const { settings } = useSettings();

  if (settings.offline) {
    return (
      <Screen>
        <Heading title="Rozmowa" />
        <OfflineNotice />
      </Screen>
    );
  }
  return <Conversation listingId={listingId} withParam={withParam} me={settings.username} />;
}

function Conversation({ listingId, withParam, me }: { listingId: number; withParam: string | null; me: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useAppTheme();
  const listing = useListingRef(listingId);
  const role = useMemo(
    () => (listing.data ? chatRole(listing.data, me, withParam) : null),
    [listing.data, me, withParam],
  );
  const canLoad = !!role && (!role.amSeller || !!role.withUser);
  const messages = useChatMessages(listingId, role?.withUser ?? null, canLoad);
  const send = useSendMessage(listingId, role?.withUser ?? null);
  const [draft, setDraft] = useState('');
  const { ref: keyboardRef, onLayout: onKeyboardLayout, inset: keyboardInset } = useKeyboardInset();

  const items = messages.data?.items;
  const reversed = useMemo(() => (items ? [...items].reverse() : []), [items]);
  const count = items?.length ?? 0;

  // Otwarcie rozmowy oznacza wiadomości jako przeczytane: odśwież listę i licznik.
  useEffect(() => {
    if (count > 0) {
      queryClient.invalidateQueries({ queryKey: ['community', 'conversations'] });
      queryClient.invalidateQueries({ queryKey: ['community', 'unread'] });
    }
  }, [count, queryClient]);
  useFocusEffect(
    useCallback(
      () => () => {
        queryClient.invalidateQueries({ queryKey: ['community', 'conversations'] });
        queryClient.invalidateQueries({ queryKey: ['community', 'unread'] });
      },
      [queryClient],
    ),
  );

  function changeDraft(text: string) {
    setDraft(text);
    if (send.error) send.reset();
  }

  function submit() {
    const body = cleanText(draft, MESSAGE_MAX);
    if (!body || send.isPending) return;
    send.mutate(body, { onSuccess: () => setDraft('') });
  }

  const notFound =
    !Number.isFinite(listingId) || (listing.error instanceof ApiError && listing.error.status === 404);
  if (notFound || !listing.data || !role) {
    return (
      <Screen>
        <Heading title="Rozmowa" />
        {notFound ? (
          <Card notice>
            <AppText variant="p">Nie ma takiego ogłoszenia.</AppText>
          </Card>
        ) : (
          <LoadState loading={listing.isPending} error={listing.error} onRetry={() => listing.refetch()} />
        )}
      </Screen>
    );
  }

  const blocked = messages.isSuccess || !canLoad ? composeBlockReason(role, listing.data.is_active, count) : null;
  const sendError = send.error ? chatErrorText(send.error, role.amSeller) : null;
  const loadError = messages.error ? chatErrorText(messages.error, role.amSeller) : null;
  const peer = role.peer;
  const peerHeader = (
    <View style={styles.peerRow}>
      <ChatAvatar username={peer ?? listing.data.title} />
      <AppText raw={!!peer} bold numberOfLines={1} style={styles.peer}>
        {peer ?? 'Twoje ogłoszenie'}
      </AppText>
    </View>
  );

  return (
    <Screen fixed>
      <View
        ref={keyboardRef}
        onLayout={onKeyboardLayout}
        style={[styles.flex, { paddingBottom: keyboardInset }]}
      >
        <View style={styles.header}>
          {peer ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={peer}
              hitSlop={6}
              onPress={() => router.push(`/person/${encodeURIComponent(peer)}`)}
              style={({ pressed }) => [styles.peerLink, pressed && styles.pressed]}
            >
              {peerHeader}
            </Pressable>
          ) : (
            peerHeader
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={listing.data.title}
            hitSlop={6}
            onPress={() => router.push(`/listing/${listingId}`)}
            style={({ pressed }) => [styles.listing, pressed && styles.pressed]}
          >
            <AppText variant="meta" raw numberOfLines={1} color={colors.accent} style={styles.listingTitle}>
              {listing.data.title}
            </AppText>
            <ChevronRight size={14} color={colors.accent} />
          </Pressable>
        </View>
        <View style={[styles.divider, { borderTopColor: colors.line }]} />

        <View style={styles.flex}>
          {loadError ? (
            <Card notice>
              <AppText variant="p" raw={loadError.raw}>
                {loadError.text}
              </AppText>
            </Card>
          ) : messages.isPending && canLoad ? (
            <LoadState loading error={null} onRetry={() => messages.refetch()} />
          ) : !canLoad ? null : count === 0 ? (
            <AppText variant="p">Nie ma jeszcze wiadomości. Rozpocznij rozmowę.</AppText>
          ) : (
            <FlatList<Message>
              inverted
              data={reversed}
              keyExtractor={(m) => String(m.id)}
              renderItem={({ item }) => <ChatBubble message={item} mine={isMine(item, me)} />}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.list}
              accessibilityLabel="Wiadomości"
            />
          )}
        </View>

        {blocked ? (
          <AppText variant="meta" style={styles.note}>
            {blocked}
          </AppText>
        ) : null}
        {sendError ? (
          <AppText variant="meta" raw={sendError.raw} color={colors.red} style={styles.note}>
            {sendError.text}
          </AppText>
        ) : null}
        <ChatCompose value={draft} onChange={changeDraft} onSend={submit} sending={send.isPending} disabled={!!blocked} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: 'center', gap: 6 },
  peerLink: { maxWidth: '100%' },
  peerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, maxWidth: '100%' },
  peer: { fontSize: 22, lineHeight: 28, flexShrink: 1 },
  listing: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, maxWidth: '100%' },
  listingTitle: { marginTop: 0, flexShrink: 1 },
  pressed: { opacity: 0.7 },
  divider: { borderTopWidth: 1, marginTop: 13, marginBottom: 4 },
  list: { paddingVertical: 8 },
  note: { marginBottom: 6 },
});

export default function ChatScreen() {
  const params = useLocalSearchParams<{ listingId: string; with?: string }>();
  const wide = useWideLayout();
  return wide ? <DeskConversations listingId={Number(params.listingId)} withUser={params.with} /> : <PhoneChatScreen />;
}
