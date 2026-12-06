/** Szuflada czatu z Kaczką AI obok panelu (`/api/assistant/ask`, historia tylko w pamięci). */
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAskAssistant, useAssistantStatus } from '@/features/assistant/api';
import {
  buildHistory,
  scanContextSubtitle,
  scanContextTitle,
  scanWelcomeMessage,
  starterPrompts,
} from '@/features/assistant/logic';
import type { ChatMessage, DuckChatContext } from '@/features/assistant/types';
import { DuckChatter } from '@/duck/DuckChatter';

import { useDeskState } from '../state';
import { BRAND_FONT, DESK, useDesk } from '../theme/useDesk';
import { Chip, Icon, IconBtn, Txt } from '../ui/kit';
import { MessageInput } from '../ui/MessageInput';

type Msg = ChatMessage & { error?: boolean };

const DEFAULT_WELCOME = 'Kwa! Jestem Naczelny Złomiarz. Pogadajmy o odzysku elektroniki — co dziś naprawiasz?';

let nextId = 0;
const newId = () => `m${Date.now()}-${nextId++}`;

export function DuckDrawer({ onClose }: { onClose: () => void }) {
  const c = useDesk();
  const status = useAssistantStatus();
  const ask = useAskAssistant();
  const { duckContext, clearDuckContext } = useDeskState();
  const [messages, setMessages] = useState<Msg[]>(() => [scanWelcomeMessage(duckContext, DEFAULT_WELCOME)]);
  const [text, setText] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const prevContextRef = useRef<DuckChatContext | null>(duckContext);
  const enabled = status.data?.enabled === true;
  const prompts = useMemo(() => starterPrompts(duckContext), [duckContext]);

  useEffect(() => {
    if (prevContextRef.current === duckContext) return;
    prevContextRef.current = duckContext;
    setMessages((prev) => {
      if (duckContext != null || (prev.length <= 1 && (prev.length === 0 || prev[0].welcome))) {
        return [scanWelcomeMessage(duckContext, DEFAULT_WELCOME)];
      }
      return prev;
    });
  }, [duckContext]);

  function send(questionOverride?: string) {
    const question = (questionOverride ?? text).trim();
    if (!question || ask.isPending || !enabled) return;
    const history = buildHistory(messages);
    const mine: Msg = { id: newId(), role: 'user', text: question };
    setMessages((m) => [...m, mine]);
    if (questionOverride === undefined) setText('');
    const controller = new AbortController();
    ask.mutate(
      {
        request: {
          question,
          history,
          include_inventory: true,
          ...(duckContext?.componentId != null ? { component_id: duckContext.componentId } : {}),
          ...(duckContext?.deviceId != null ? { device_id: duckContext.deviceId } : {}),
          ...(duckContext?.scanContext != null ? { scan_context: duckContext.scanContext } : {}),
        },
        signal: controller.signal,
      },
      {
        onSuccess: (res) =>
          setMessages((m) => [...m, { id: newId(), role: 'assistant', text: res.answer, warnings: res.warnings }]),
        onError: (err) => setMessages((m) => [...m, { id: newId(), role: 'assistant', text: err.message, error: true }]),
      },
    );
  }

  const contextSubtitle = duckContext ? scanContextSubtitle(duckContext) : null;

  return (
    <View style={[st.drawer, { backgroundColor: c.bg, borderColor: c.accentLine }]}>
      <View style={[st.top, { borderBottomColor: c.line }]}>
        <DuckChatter mode={ask.isPending ? 'thinking' : 'idle'} size={54} />
        <View style={{ flex: 1 }}>
          <Txt size={21} color={c.accent} style={{ fontFamily: BRAND_FONT, textTransform: 'uppercase', letterSpacing: 2 }}>Naczelny Złomiarz</Txt>
          <Txt size={13} color={c.muted}>{enabled ? 'asystent warsztatu' : 'asystent wyłączony na tym serwerze'}</Txt>
        </View>
        <IconBtn icon="close" label="Zamknij" size={42} onPress={onClose} />
      </View>

      {duckContext ? (
        <View style={[st.ctxBanner, { borderBottomColor: c.line, backgroundColor: c.panel }]}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Txt bold size={13} color={c.accent} numberOfLines={1}>
              {scanContextTitle(duckContext)}
            </Txt>
            {contextSubtitle ? (
              <Txt size={12} color={c.muted} numberOfLines={2}>
                {contextSubtitle}
              </Txt>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Usuń kontekst"
            hitSlop={6}
            onPress={clearDuckContext}
            style={st.ctxClose}
          >
            <Icon name="close" size={16} color={c.accent} />
          </Pressable>
        </View>
      ) : null}

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={st.msgs} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {messages.map((m) => (
          <View
            key={m.id}
            style={[st.msg, m.role === 'user' ? { alignSelf: 'flex-end', borderColor: c.contentLine, backgroundColor: c.contentSoft } : { borderColor: c.line, backgroundColor: c.panel }]}>
            <Txt caps size={12} color={m.role === 'user' ? c.content : c.accent}>{m.role === 'user' ? 'Ty' : 'Naczelny Złomiarz'}</Txt>
            {m.warnings?.map((w, idx) => (
              <View key={idx} style={[st.warn, { borderColor: c.alert }]}>
                <Txt size={12} color={c.alert}>{w}</Txt>
              </View>
            ))}
            <Txt size={15} color={m.error ? c.alert : c.text}>{m.text}</Txt>
          </View>
        ))}
        {ask.isPending ? <Txt size={14} color={c.muted}>Naczelny Złomiarz myśli…</Txt> : null}
      </ScrollView>

      {messages.length === 1 && !ask.isPending && enabled ? (
        <View style={[st.prompts, { borderTopColor: c.line }]}>
          {prompts.map((prompt) => (
            <Chip key={prompt} label={prompt} onPress={() => send(prompt)} />
          ))}
        </View>
      ) : null}

      <View style={[st.form, { borderTopColor: c.line }]}>
        <MessageInput value={text} onChange={setText} onSubmit={() => send()} editable={enabled} placeholder="zapytaj Naczelnego Złomiarza…" />
        <Pressable accessibilityRole="button" accessibilityLabel="Wyślij" onPress={() => send()} style={[st.send, { backgroundColor: c.accent }]}>
          <Icon name="send" size={22} color={c.bg} />
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  drawer: { position: 'absolute', top: 0, bottom: 0, right: DESK.navWidth, width: 460, borderWidth: 1, zIndex: 40 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1 },
  ctxBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: 1 },
  ctxClose: { padding: 4 },
  msgs: { padding: 16, gap: 12 },
  msg: { maxWidth: '86%', padding: 12, borderWidth: 1, gap: 4 },
  warn: { borderWidth: 1, padding: 6, marginBottom: 4 },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 10, borderTopWidth: 1 },
  form: { flexDirection: 'row', borderTopWidth: 1 },
  send: { width: 56, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
});
