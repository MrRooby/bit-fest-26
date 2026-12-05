/**
 * Powiadomienia (`GET /api/notifications`) i zapamiętane obejrzenie. Klucze zapytań od 'notifications'.
 * Odświeżanie co 60 s tylko w trybie online; w trybie offline nie ma zapytań do serwera.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '@/api/useApi';
import { useSettings } from '@/settings/SettingsProvider';

import { countNew, MAX_PAGE, POLL_MS, seenKey, type NotificationPage, type SeenState } from './logic';
import { loadSeen, saveSeen } from './seen';

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (server: string | null, user: string | null) => ['notifications', 'list', server, user] as const,
  seen: (key: string | null) => ['notifications', 'seen', key] as const,
};

function useAccount() {
  const { settings } = useSettings();
  const { serverUrl, username, offline } = settings;
  return { serverUrl, username, online: !offline && !!serverUrl && !!username, key: seenKey(serverUrl, username) };
}

export function useNotifications() {
  const api = useApi();
  const { serverUrl, username, online } = useAccount();
  return useQuery({
    queryKey: notificationKeys.list(serverUrl, username),
    queryFn: () => api<NotificationPage>('/api/notifications', { query: { limit: MAX_PAGE } }),
    enabled: online,
    refetchInterval: online ? POLL_MS : false,
    staleTime: 10_000,
  });
}

export function useNotificationsSeen() {
  const { key } = useAccount();
  return useQuery({
    queryKey: notificationKeys.seen(key),
    queryFn: () => (key ? loadSeen(key) : Promise.resolve(null)),
    enabled: !!key,
    staleTime: Infinity,
  });
}

/** Zapis obejrzenia; stan w pamięci zmienia się od razu (znaczek znika bez czekania na zapis). */
export function useMarkSeen() {
  const queryClient = useQueryClient();
  const { key } = useAccount();
  return useMutation({
    mutationFn: async (state: SeenState) => {
      if (key) await saveSeen(key, state);
    },
    onMutate: (state) => {
      queryClient.setQueryData(notificationKeys.seen(key), state);
    },
  });
}

/** Liczba nowych powiadomień do znaczka na dzwonku (0 w trybie offline). */
export function useNewNotificationsCount(): number {
  const { online } = useAccount();
  const list = useNotifications();
  const seen = useNotificationsSeen();
  if (!online || !list.data || !seen.isSuccess) return 0;
  return countNew(list.data.items, seen.data?.seenAt);
}
