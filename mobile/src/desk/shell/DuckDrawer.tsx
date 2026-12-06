/** Szuflada czatu z Kaczką AI obok panelu (`/api/assistant/ask`, historia tylko w pamięci). */
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAskAssistant, useAssistantStatus } from '@/features/assistant/api';
import { buildHistory } from '@/features/assistant/logic';
import type { ChatMessage } from '@/features/assistant/types';
import { DuckChatter } from '@/duck/DuckChatter';

import { BRAND_FONT, DESK, useDesk } from '../theme/useDesk';
import { Icon, IconBtn, Txt } from '../ui/kit';
import { MessageInput } from '../ui/MessageInput';

type Msg = ChatMessage & { error?: boolean };

const WELCOME: Msg = { id: 'welcome', role: 'assistant', text: 'Kwa! Jestem Naczelny Złomiarz. Pogadajmy o odzysku elektroniki — co dziś naprawiasz?', welcome: true };

let nextId = 0;
const newId = () => `m${Date.now()}-${nextId++}`;

export function DuckDrawer({ onClose }: { onClose: () => void }) {
  const c = useDesk();
  const status = useAssistantStatus();
  const ask = useAskAssistant();
  const [messages, setMessages] = useState<Msg[]>(() => [WELCOME]);
  const [text, setText] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const enabled = status.data?.enabled === true;

  function send() {
    const question = text.trim();
    if (!question || ask.isPending || !enabled) return;
    const history = buildHistory(messages);
    const mine: Msg = { id: newId(), role: 'user', text: question };
    setMessages((m) => [...m, mine]);
    setText('');
    const controller = new AbortController();
    ask.mutate(
      { request: { question, history, include_inventory: true }, signal: controller.signal },
      {
        onSuccess: (res) => setMessages((m) => [...m, { id: newId(), role: 'assistant', text: res.answer }]),
        onError: (err) => setMessages((m) => [...m, { id: newId(), role: 'assistant', text: err.message, error: true }]),
      },
    );
  }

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
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={st.msgs} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {messages.map((m) => (
          <View
            key={m.id}
            style={[st.msg, m.role === 'user' ? { alignSelf: 'flex-end', borderColor: c.contentLine, backgroundColor: c.contentSoft } : { borderColor: c.line, backgroundColor: c.panel }]}>
            <Txt caps size={12} color={m.role === 'user' ? c.content : c.accent}>{m.role === 'user' ? 'Ty' : 'Naczelny Złomiarz'}</Txt>
            <Txt size={15} color={m.error ? c.alert : c.text}>{m.text}</Txt>
          </View>
        ))}
        {ask.isPending ? <Txt size={14} color={c.muted}>Naczelny Złomiarz myśli…</Txt> : null}
      </ScrollView>
      <View style={[st.form, { borderTopColor: c.line }]}>
        <MessageInput value={text} onChange={setText} onSubmit={send} editable={enabled} placeholder="zapytaj Naczelnego Złomiarza…" />
        <Pressable accessibilityRole="button" accessibilityLabel="Wyślij" onPress={send} style={[st.send, { backgroundColor: c.accent }]}>
          <Icon name="send" size={22} color={c.bg} />
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  drawer: { position: 'absolute', top: 0, bottom: 0, right: DESK.navWidth, width: 460, borderWidth: 1, zIndex: 40 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1 },
  msgs: { padding: 16, gap: 12 },
  msg: { maxWidth: '86%', padding: 12, borderWidth: 1, gap: 4 },
  form: { flexDirection: 'row', borderTopWidth: 1 },
  send: { width: 56, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
});
