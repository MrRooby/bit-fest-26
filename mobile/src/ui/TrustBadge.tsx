/** Ranga zaufania przy komponencie, urządzeniu i ogłoszeniu (GUI.md: Nowe / Potwierdzone / Zaufane / Zweryfikowane). */
import { Tag } from './Tag';
import { TRUST_RANK_LABELS, TRUST_RANK_TONES, type TrustRank } from './trust';

type Props = { rank: TrustRank; points?: number };

export function TrustBadge({ rank, points }: Props) {
  const label = TRUST_RANK_LABELS[rank];
  return <Tag label={points === undefined ? label : `${label} · ${points}`} tone={TRUST_RANK_TONES[rank]} />;
}
