/** Rangi zaufania treści z backendu (`core/trust.py`, docs/backend/domain-rules.md). */

export type TrustRank = 'new' | 'confirmed' | 'trusted' | 'verified';

export const TRUST_RANK_LABELS: Record<TrustRank, string> = {
  new: 'Nowe',
  confirmed: 'Potwierdzone',
  trusted: 'Zaufane',
  verified: 'Zweryfikowane',
};

/** Kolor znacznika: nowe treści ostrzegawczo (jak „niezweryfikowane” w projekcie), zaufane na zielono. */
export const TRUST_RANK_TONES: Record<TrustRank, 'default' | 'warn' | 'good'> = {
  new: 'warn',
  confirmed: 'default',
  trusted: 'good',
  verified: 'good',
};

export function isTrustRank(value: unknown): value is TrustRank {
  return value === 'new' || value === 'confirmed' || value === 'trusted' || value === 'verified';
}
