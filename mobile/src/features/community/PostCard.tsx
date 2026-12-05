/** Post w wątku forum: autor, poziom, data, treść; przy własnym poście edycja i usuwanie. */
import { Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Field } from '@/ui/Field';
import { Tag } from '@/ui/Tag';

import type { Post } from './api';
import { cleanText, formatWhen, POST_MAX, wasEdited } from './logic';

type Props = {
  post: Post;
  mine: boolean;
  /** Ostatni post w wątku: usunięcie usuwa też wątek. */
  onlyPost: boolean;
  onSave: (content: string) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
};

export function PostCard({ post, mine, onlyPost, onSave, onDelete }: Props) {
  const { colors } = useAppTheme();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState(post.content);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, after: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      after();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const content = cleanText(text, POST_MAX);
    if (!content) return;
    run(() => onSave(content), () => setEditing(false));
  }

  return (
    <Card>
      <View style={styles.head}>
        <AppText bold raw style={styles.author}>
          {post.author}
        </AppText>
        <Tag label={`Poziom ${post.author_level}`} />
      </View>
      <AppText variant="meta" raw>
        {formatWhen(post.created_at)}
        {wasEdited(post) ? (
          <AppText variant="meta">{` · edytowano ${formatWhen(post.updated_at)}`}</AppText>
        ) : null}
      </AppText>

      {editing ? (
        <>
          <Field value={text} onChangeText={setText} multiline maxLength={POST_MAX} accessibilityLabel="Treść posta" />
          <View style={styles.actions}>
            <Button label="Zapisz zmiany" onPress={save} loading={busy} disabled={!cleanText(text, POST_MAX)} />
            <Button
              label="Anuluj"
              variant="muted"
              disabled={busy}
              onPress={() => {
                setText(post.content);
                setEditing(false);
                setError(null);
              }}
            />
          </View>
        </>
      ) : (
        <AppText variant="p" raw selectable color={colors.text}>
          {post.content}
        </AppText>
      )}

      {mine && !editing ? (
        confirming ? (
          <>
            <AppText variant="meta">
              {onlyPost ? 'To jedyny post w wątku. Usunięcie usunie cały wątek.' : 'Usunąć ten post?'}
            </AppText>
            <View style={styles.actions}>
              <Button label="Usuń" icon={Trash2} loading={busy} onPress={() => run(onDelete, () => setConfirming(false))} />
              <Button label="Anuluj" variant="muted" disabled={busy} onPress={() => setConfirming(false)} />
            </View>
          </>
        ) : (
          <View style={styles.actions}>
            <Button
              label="Edytuj"
              icon={Pencil}
              variant="secondary"
              onPress={() => {
                setText(post.content);
                setEditing(true);
              }}
            />
            <Button label="Usuń" icon={Trash2} variant="muted" onPress={() => setConfirming(true)} />
          </View>
        )
      ) : null}

      {error ? (
        <AppText variant="small" raw color={colors.red} style={styles.error}>
          {error}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  author: { fontSize: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  error: { marginTop: 6 },
});
