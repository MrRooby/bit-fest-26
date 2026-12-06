/**
 * Czat z AI Kaczką (`duckConversationPage` z wersji webowej, `.chat-screen` z projektu).
 * Historia rozmowy żyje tylko w pamięci ekranu; do serwera idą ostatnie pełne wymiany.
 */
import { RotateCcw } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { DuckChatter, type ChatterMode } from '@/duck/DuckChatter';
import { useKeyboardInset } from '@/features/community/useKeyboardInset';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { IconButton } from '@/ui/IconButton';
import { OfflineNotice } from '@/ui/OfflineNotice';
import { Screen } from '@/ui/Screen';

import { AskError, useAskAssistant, useAssistantStatus } from './api';
import { AskCompose } from './components/AskCompose';
import { MessageBubble } from './components/MessageBubble';
import {
  buildHistory,
  classifyAskError,
  DEFAULT_MAX_QUESTION_CHARS,
  messageId,
  questionError,
  talkDurationMs,
  welcomeMessage,
  type AskFailure,
} from './logic';
import type { ChatMessage } from './types';

type Failure = { failure: AskFailure; question: string };

function ChatHeader({ mode, status, onReset }: { mode: ChatterMode; status: string; onReset: () => void }) {
  const { colors } = useAppTheme();
  return (
    <>
      <View style={styles.header}>
        <View style={[styles.duckFrame, { borderColor: colors.accent, backgroundColor: colors.highlight }]}>
          <DuckChatter mode={mode} size={78} />
        </View>
        <View style={styles.headerText}>
          <AppText variant="eyebrow" style={styles.eyebrow}>
            Asystent / warsztat
          </AppText>
          <AppText bold style={styles.title}>
            Naczelny Złomiarz
          </AppText>
          <AppText variant="meta" accessibilityLiveRegion="polite" style={styles.status}>
            {status}
          </AppText>
        </View>
        <IconButton icon={RotateCcw} label="Nowa rozmowa" onPress={onReset} />
      </View>
      <View style={[styles.divider, { borderTopColor: colors.line }]} />
    </>
  );
}

export function DuckChatView() {
  const { settings } = useSettings();
  const { colors } = useAppTheme();
  const status = useAssistantStatus();
  const ask = useAskAssistant();
  const me = settings.username ?? '';

  const [messages, setMessages] = useState<ChatMessage[]>(() => [welcomeMessage()]);
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<ChatterMode>('idle');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [retryReady, setRetryReady] = useState(true);
  const [inputError, setInputError] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const talkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { ref: keyboardRef, onLayout: onKeyboardLayout, inset: keyboardInset } = useKeyboardInset();

  const maxChars = status.data?.max_question_chars || DEFAULT_MAX_QUESTION_CHARS;
  const enabled = status.data?.enabled === true;

  const clearTimers = useCallback(() => {
    if (talkTimer.current) clearTimeout(talkTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    talkTimer.current = null;
    retryTimer.current = null;
  }, []);

  useEffect(
    () => () => {
      controller.current?.abort();
      clearTimers();
    },
    [clearTimers],
  );

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      const error = questionError(question, maxChars);
      if (error) {
        setInputError(error);
        return;
      }
      if (sending) return;

      // Pytania bez odpowiedzi nie zostają w rozmowie (ponowienie dodaje je od nowa).
      const base = messages.filter((m) => !m.failed);
      const history = buildHistory(base);
      const userMessage: ChatMessage = { id: messageId(), role: 'user', text: question };
      const gen = generation.current;
      const c = new AbortController();
      controller.current = c;
      clearTimers();

      setMessages([...base, userMessage]);
      setFreshId(userMessage.id);
      setDraft('');
      setInputError(null);
      setFailure(null);
      setRetryReady(true);
      setSending(true);
      setMode('thinking');

      try {
        const response = await ask.mutateAsync({
          request: { question, include_inventory: true, history },
          signal: c.signal,
        });
        if (gen !== generation.current) return;
        const reply: ChatMessage = {
          id: messageId(),
          role: 'assistant',
          text: response.answer,
          sources: response.sources,
          warnings: response.warnings,
        };
        setMessages((prev) => [...prev, reply]);
        setFreshId(reply.id);
        setMode('talking');
        talkTimer.current = setTimeout(() => setMode('idle'), talkDurationMs(response.answer));
      } catch (e) {
        if (gen !== generation.current || c.signal.aborted) return;
        const info =
          e instanceof AskError
            ? e.failure
            : classifyAskError({ status: null, code: null, message: describeError(e), retryAfterSec: null });
        setMessages((prev) => prev.map((m) => (m.id === userMessage.id ? { ...m, failed: true } : m)));
        setFailure({ failure: info, question });
        setMode('idle');
        if (info.disabled) void status.refetch();
        if (info.retryAfterSec) {
          setRetryReady(false);
          retryTimer.current = setTimeout(() => setRetryReady(true), info.retryAfterSec * 1000);
        }
      } finally {
        if (gen === generation.current) setSending(false);
      }
    },
    [ask, clearTimers, maxChars, messages, sending, status],
  );

  const reset = useCallback(() => {
    generation.current += 1;
    controller.current?.abort();
    clearTimers();
    setMessages([welcomeMessage()]);
    setFreshId(null);
    setDraft('');
    setFailure(null);
    setInputError(null);
    setRetryReady(true);
    setSending(false);
    setMode('idle');
  }, [clearTimers]);

  const reversed = useMemo(() => [...messages].reverse(), [messages]);

  if (settings.offline) {
    return (
      <Screen>
        <ChatHeader mode="idle" status="Tryb offline" onReset={reset} />
        <OfflineNotice />
        <Card notice>
          <AppText variant="p">Rozmowa z Naczelnym Złomiarzem wymaga połączenia z serwerem obsługującym AI.</AppText>
        </Card>
      </Screen>
    );
  }

  const statusText = sending
    ? 'Naczelny Złomiarz myśli…'
    : status.isPending
      ? 'Sprawdzam połączenie…'
      : enabled
        ? 'Gotowa do rozmowy'
        : 'Niedostępna';

  let blocker: ReactNode = null;
  if (status.isError) {
    blocker = (
      <Card notice>
        <AppText variant="p" raw>
          {describeError(status.error)}
        </AppText>
        <Button label="Spróbuj ponownie" variant="secondary" onPress={() => void status.refetch()} />
      </Card>
    );
  } else if (status.data && !enabled) {
    blocker = (
      <Card notice>
        <AppText bold>AI KACZKA ŚPI</AppText>
        <AppText variant="p">
          Rozmowa z Naczelnym Złomiarzem wymaga połączenia z serwerem obsługującym AI. Ten serwer ma wyłączony moduł asystenta.
        </AppText>
        <Button label="Sprawdź ponownie" variant="secondary" loading={status.isFetching} onPress={() => void status.refetch()} />
      </Card>
    );
  }

  return (
    <Screen fixed>
      <View ref={keyboardRef} onLayout={onKeyboardLayout} style={[styles.flex, { paddingBottom: keyboardInset }]}>
        <ChatHeader mode={mode} status={statusText} onReset={reset} />
        <FlatList<ChatMessage>
          inverted
          style={styles.flex}
          data={reversed}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <MessageBubble message={item} me={me} animate={item.id === freshId} />}
          ListHeaderComponent={
            sending ? (
              <AppText variant="meta" style={styles.thinking}>
                Naczelny Złomiarz przeszukuje bazę…
              </AppText>
            ) : undefined
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          accessibilityLabel="Wiadomości"
        />
        {blocker}
        {failure ? (
          <View style={[styles.failure, { borderColor: colors.red }]} accessibilityRole="alert">
            <AppText raw={failure.failure.raw} color={colors.red} style={styles.failureText}>
              {failure.failure.text}
            </AppText>
            {failure.failure.retry ? (
              <Button
                label={retryReady ? 'Ponów' : `Ponów za ${failure.failure.retryAfterSec} s`}
                variant="secondary"
                disabled={!retryReady || sending}
                onPress={() => void send(failure.question)}
              />
            ) : null}
          </View>
        ) : null}
        {inputError ? (
          <AppText variant="meta" color={colors.red} style={styles.note}>
            {inputError}
          </AppText>
        ) : null}
        <AskCompose
          value={draft}
          onChange={(text) => {
            setDraft(text);
            if (inputError) setInputError(null);
          }}
          onSend={() => void send(draft)}
          sending={sending}
          disabled={!enabled}
          maxChars={maxChars}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  duckFrame: { width: 92, height: 92, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: { marginBottom: 2 },
  title: { fontSize: 22, lineHeight: 28 },
  status: { marginTop: 2 },
  divider: { borderTopWidth: 1, marginTop: 13, marginBottom: 4 },
  list: { paddingVertical: 8 },
  thinking: { marginVertical: 8 },
  failure: { borderWidth: 1, padding: 10, gap: 8, marginBottom: 8 },
  failureText: { fontSize: 11, lineHeight: 16 },
  note: { marginBottom: 6 },
});
