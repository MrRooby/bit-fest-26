/**
 * Ranga i ocena wpisu z projektu (`.device-verification`): tag rangi, pod nim „Like” / „Dislike”.
 * „Like” to głos zaufania (`POST /api/votes`, przełącznik), „Dislike” zostaje lokalnie jak w projekcie.
 */
import { ThumbsDown, ThumbsUp } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { describeError } from '@/api/client';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { useToast } from '@/ui/Toast';
import { TrustBadge } from '@/ui/TrustBadge';
import { TRUST_RANK_LABELS, type TrustRank } from '@/ui/trust';

import { useVote } from '../api';

type Props = {
  type: 'component' | 'device';
  id: number;
  rank: TrustRank;
  points: number;
  disabled?: boolean;
};

export function ItemVotes({ type, id, rank, points, disabled }: Props) {
  const t = useT();
  const toast = useToast();
  const vote = useVote();
  const [choice, setChoice] = useState<'like' | 'dislike' | null>(null);

  function sendVote(onDone: (voted: boolean) => void) {
    vote.mutate(
      { item_type: type, item_id: id },
      {
        onSuccess: (result) => onDone(result.voted),
        onError: (error) => toast.show(describeError(error)),
      },
    );
  }

  function like() {
    sendVote((voted) => {
      setChoice(voted ? 'like' : null);
      if (voted) toast.show(`${t('Dziękujemy za potwierdzenie. Ranga')}: ${t(TRUST_RANK_LABELS[rank])}`);
    });
  }

  function dislike() {
    if (choice === 'like') {
      sendVote((voted) => setChoice(voted ? 'like' : 'dislike'));
      return;
    }
    setChoice(choice === 'dislike' ? null : 'dislike');
  }

  return (
    <View style={styles.box}>
      <View style={styles.badge}>
        <TrustBadge rank={rank} points={points} />
      </View>
      <View style={styles.votes} accessibilityLabel={type === 'component' ? 'Oceń komponent' : 'Oceń urządzenie'}>
        <Button
          label="Like"
          raw
          small
          tone="green"
          icon={ThumbsUp}
          variant={choice === 'like' ? 'primary' : 'secondary'}
          onPress={like}
          loading={vote.isPending}
          disabled={disabled}
          style={styles.vote}
        />
        <Button
          label="Dislike"
          raw
          small
          tone="red"
          icon={ThumbsDown}
          variant={choice === 'dislike' ? 'primary' : 'secondary'}
          onPress={dislike}
          disabled={disabled || vote.isPending}
          style={styles.vote}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, marginTop: 4, marginBottom: 10 },
  badge: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  votes: { flexDirection: 'row', gap: 7 },
  vote: { flex: 1, minWidth: 0, minHeight: 40, padding: 7, paddingVertical: 7, paddingHorizontal: 7 },
});
