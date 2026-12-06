/** Rozmowa przy ogłoszeniu (jak na OLX): wiadomości od najstarszej i pole nowej wiadomości. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useChatMessages, useSendMessage } from '@/features/community/api';
import { useSettings } from '@/settings/SettingsProvider';

import { useDesk } from '../theme/useDesk';
import { formatDate } from './format';
import { Btn, Input, Txt } from './kit';

export function ChatBox({ listingId, withUser, minHeight = 220 }: { listingId: number; withUser: string | null; minHeight?: number }) {
  const c = useDesk();
  const { settings } = useSettings();
  const me = settings.username;
  const chat = useChatMessages(listingId, withUser, !!me);
  const send = useSendMessage(listingId, withUser);
  const [text, setText] = useState('');

  const submit = () => {
    const body = text.trim();
    if (!body || send.isPending) return;
    send.mutate(body, { onSuccess: () => setText('') });
  };

  const msgs = chat.data?.items ?? [];
  return (
    <View style={[st.chat, { borderColor: c.line, backgroundColor: c.panel }]}>
      <View style={[st.msgs, { minHeight }]}>
        {!me ? (
          <Txt size={15} color={c.muted}>Wybierz użytkownika, żeby pisać.</Txt>
        ) : msgs.length === 0 ? (
          <Txt size={15} color={c.muted}>{chat.isLoading ? '…' : 'Brak wiadomości.'}</Txt>
        ) : (
          msgs.map((m) => {
            const mine = m.sender === me;
            return (
              <View key={m.id} style={[st.msg, mine ? { alignSelf: 'flex-end', borderColor: c.contentLine, backgroundColor: c.contentSoft } : { borderColor: c.line2, backgroundColor: c.panel2 }]}>
                <Txt caps size={12} color={mine ? c.content : c.accent}>
                  {m.sender} <Txt size={12} color={c.dim}>{formatDate(m.created_at, true)}</Txt>
                </Txt>
                <Txt size={16}>{m.body}</Txt>
              </View>
            );
          })
        )}
      </View>
      {send.error ? <Txt size={14} color={c.alert} style={{ paddingHorizontal: 16, paddingBottom: 8 }}>{describeError(send.error)}</Txt> : null}
      <View style={[st.form, { borderTopColor: c.line }]}>
        <Input
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          editable={!!me}
          placeholder={withUser ? `wiadomość do ${withUser}…` : 'wiadomość…'}
          style={{ flex: 1, borderWidth: 0 }}
        />
        <Btn label="Wyślij" icon="send" onPress={submit} busy={send.isPending} disabled={!me} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  chat: { borderWidth: 1 },
  msgs: { padding: 20, gap: 12 },
  msg: { maxWidth: '72%', alignSelf: 'flex-start', paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1, gap: 4 },
  form: { flexDirection: 'row', borderTopWidth: 1 },
});
