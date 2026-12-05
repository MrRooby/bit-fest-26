/** Zapytania Profilu i rankingu (TanStack Query). Klucze zaczynają się od `profile`. */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import type { Me, Page, UserSummary } from '@/api/types';
import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';
import type { TrustRank } from '@/ui/trust';

import { nextOffset } from '@/features/catalog/logic';
import type { ListingType } from '@/features/catalog/types';
import type { InventoryItem } from '@/features/stock/types';

import { PROFILE_PAGE } from './logic';

/** `GET /api/users/me/points`. */
export type PointEvent = { id: number; action: string; ref_id: number | null; points: number; created_at: string };

/** Aktywne ogłoszenie na publicznym profilu. */
export type PublicListing = {
  id: number;
  type: ListingType;
  title: string;
  price: number | string | null;
  trust_points: number;
  trust_rank: TrustRank;
  created_at: string;
};

/** `GET /api/users/{username}`. */
export type PublicProfile = UserSummary & { created_at: string; listings: PublicListing[] };

/** `GET /api/leaderboard`. */
export type LeaderboardEntry = UserSummary & { position: number };

export const profileKeys = {
  all: ['profile'] as const,
  me: (user: string | null) => ['profile', 'me', user] as const,
  points: (user: string | null) => ['profile', 'points', user] as const,
  person: (username: string) => ['profile', 'person', username.toLowerCase()] as const,
  inventory: (username: string) => ['profile', 'inventory', username.toLowerCase()] as const,
  leaderboard: ['profile', 'leaderboard'] as const,
};

function useOnline(): boolean {
  const { settings } = useSettings();
  return !settings.offline;
}

/** Profil wybranego użytkownika (z e-mailem). */
export function useMe() {
  const api = useApi();
  const online = useOnline();
  const { settings } = useSettings();
  return useQuery({
    queryKey: profileKeys.me(settings.username),
    queryFn: () => api<Me>('/api/users/me'),
    enabled: online && !!settings.username,
  });
}

/** Historia moich punktów, najnowsze pierwsze. */
export function usePointHistory() {
  const api = useApi();
  const online = useOnline();
  const { settings } = useSettings();
  return useInfiniteQuery({
    queryKey: profileKeys.points(settings.username),
    queryFn: ({ pageParam }) =>
      api<Page<PointEvent>>('/api/users/me/points', { query: { limit: PROFILE_PAGE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: online && !!settings.username,
  });
}

/** Publiczny profil: punkty, poziom, aktywne ogłoszenia. */
export function usePublicProfile(username: string | null) {
  const api = useApi();
  const online = useOnline();
  return useQuery({
    queryKey: profileKeys.person(username ?? ''),
    queryFn: () => api<PublicProfile>(`/api/users/${encodeURIComponent(username!)}`),
    enabled: online && !!username,
  });
}

/** Publiczny zapas osoby. */
export function usePublicInventory(username: string | null) {
  const api = useApi();
  const online = useOnline();
  return useInfiniteQuery({
    queryKey: profileKeys.inventory(username ?? ''),
    queryFn: ({ pageParam }) =>
      api<Page<InventoryItem>>(`/api/users/${encodeURIComponent(username!)}/inventory`, {
        query: { limit: PROFILE_PAGE, offset: pageParam },
      }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: online && !!username,
  });
}

export function useLeaderboard() {
  const api = useApi();
  const online = useOnline();
  return useInfiniteQuery({
    queryKey: profileKeys.leaderboard,
    queryFn: ({ pageParam }) =>
      api<Page<LeaderboardEntry>>('/api/leaderboard', { query: { limit: PROFILE_PAGE, offset: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    enabled: online,
  });
}
