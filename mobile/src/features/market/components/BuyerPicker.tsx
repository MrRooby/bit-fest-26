/**
 * Wybór kupującego / odbierającego po nicku z `/api/users` (filtr w aplikacji).
 * Osoby, które pisały w sprawie ogłoszenia, są na początku listy.
 */
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Field } from '@/ui/Field';

import { useConversations, useUsers } from '../api';
import { buyerCandidates } from '../logic';

const VISIBLE = 30;

type Props = {
  listingId: number;
  label: string;
  value: string | null;
  onChange: (username: string) => void;
};

export function BuyerPicker({ listingId, label, value, onChange }: Props) {
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const users = useUsers();
  const conversations = useConversations();
  const [query, setQuery] = useState('');

  const chatted = useMemo(
    () =>
      (conversations.data?.items ?? []).filter((c) => c.listing_id === listingId).map((c) => c.with_username),
    [conversations.data, listingId],
  );
  const levels = useMemo(
    () => new Map((users.data?.items ?? []).map((u) => [u.username, u.level])),
    [users.data],
  );
  const candidates = useMemo(
    () =>
      buyerCandidates(
        (users.data?.items ?? []).map((u) => u.username),
        query,
        settings.username,
        chatted,
      ).slice(0, VISIBLE),
    [users.data, query, settings.username, chatted],
  );

  return (
    <View>
      <Field
        label={label}
        value={query}
        onChangeText={setQuery}
        placeholder="Wpisz nick…"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={[styles.list, { borderColor: colors.line }]}>
        {users.isPending ? (
          <ActivityIndicator color={colors.accent} style={styles.row} />
        ) : users.isError ? (
          <AppText variant="meta" style={styles.row}>
            Nie udało się wczytać użytkowników.
          </AppText>
        ) : candidates.length ? (
          candidates.map((name, index) => {
            const selected = name === value;
            const level = levels.get(name);
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onChange(name)}
                style={({ pressed }) => [
                  styles.row,
                  styles.item,
                  { backgroundColor: selected || pressed ? colors.panel2 : colors.panel },
                  index < candidates.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.line },
                ]}
              >
                <AppText raw bold={selected} color={selected ? colors.accent : colors.text} style={styles.flex}>
                  {`${selected ? '■ ' : ''}${name}`}
                </AppText>
                {chatted.includes(name) ? <AppText variant="small">z czatu</AppText> : null}
                {level != null ? <AppText variant="small">{`Poziom ${level}`}</AppText> : null}
              </Pressable>
            );
          })
        ) : (
          <AppText variant="meta" style={styles.row}>
            Brak użytkowników dla tego nicku.
          </AppText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: 1, marginTop: 6 },
  row: { padding: 11 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
