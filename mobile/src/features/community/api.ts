/**
 * Czat przy ogłoszeniach i forum (docs/backend/endpoints.md, moduły messages i forum).
 * Klucze zapytań zaczynają się od 'community'.
 */
import { useIsFocused } from 'expo-router';
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '@/api/useApi';
import type { Page } from '@/api/types';
import { useSettings } from '@/settings/SettingsProvider';

import { MAX_PAGE, latestWindowOffset } from './logic';

export type Message = {
  id: number;
  listing_id: number;
  sender: string;
  recipient: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

export type Conversation = {
  listing_id: number;
  listing_title: string;
  listing_is_active: boolean;
  with_username: string;
  last_message: Message;
  unread: number;
};

/** Pola ogłoszenia potrzebne czatowi (ListingOut ma ich więcej). */
export type ListingRef = {
  id: number;
  title: string;
  is_active: boolean;
  seller: { username: string; level: number };
};

export type ThreadSummary = {
  id: number;
  title: string;
  author: string;
  reply_count: number;
  tags: string[];
  created_at: string;
  last_post_at: string;
};

/** Kolejność listy wątków; `unanswered` pokazuje tylko wątki bez odpowiedzi. */
export type ThreadSort = 'active' | 'newest' | 'popular' | 'unanswered';

export type ThreadFilters = {
  /** Wybrany tag albo `null` (wszystkie). */
  tag?: string | null;
  /** Fraza w tytule albo tagach. */
  q?: string;
  sort?: ThreadSort;
};

export type TagCount = { tag: string; thread_count: number };

export type Post = {
  id: number;
  thread_id: number;
  author: string;
  author_level: number;
  content: string;
  created_at: string;
  updated_at: string;
};

export type ThreadDetail = {
  id: number;
  title: string;
  author: string;
  tags: string[];
  created_at: string;
  posts: Post[];
};

const CHAT_POLL_MS = 4_000;
const LIST_POLL_MS = 30_000;

export const communityKeys = {
  all: ['community'] as const,
  conversations: (user: string | null) => ['community', 'conversations', user] as const,
  unread: (user: string | null) => ['community', 'unread', user] as const,
  listing: (id: number) => ['community', 'listing', id] as const,
  chat: (user: string | null, listingId: number, withUser: string | null) =>
    ['community', 'chat', user, listingId, withUser] as const,
  threads: ['community', 'threads'] as const,
  threadList: ({ tag, q, sort }: ThreadFilters) =>
    ['community', 'threads', tag ?? null, q?.trim() ?? '', sort ?? 'active'] as const,
  forumTags: ['community', 'forum-tags'] as const,
  thread: (id: number) => ['community', 'thread', id] as const,
};

function useOnline() {
  const { settings } = useSettings();
  return { online: !settings.offline, username: settings.username };
}

/** Moje rozmowy, ostatnio aktywne pierwsze; odświeżane co 30 s przy widocznym ekranie. */
export function useConversations(active = true) {
  const api = useApi();
  const focused = useIsFocused();
  const { online, username } = useOnline();
  return useQuery({
    queryKey: communityKeys.conversations(username),
    queryFn: () => api<Page<Conversation>>('/api/messages', { query: { limit: MAX_PAGE } }),
    enabled: online && active,
    refetchInterval: focused && active ? LIST_POLL_MS : false,
    staleTime: 5_000,
  });
}

/** Liczba nieprzeczytanych wiadomości do mnie (np. znaczek na zakładce). */
export function useUnreadCount() {
  const api = useApi();
  const focused = useIsFocused();
  const { online, username } = useOnline();
  return useQuery({
    queryKey: communityKeys.unread(username),
    queryFn: () => api<{ unread: number }>('/api/messages/unread'),
    enabled: online,
    refetchInterval: focused ? LIST_POLL_MS : false,
    staleTime: 5_000,
    select: (data) => data.unread,
  });
}

function listingQuery(api: ReturnType<typeof useApi>, id: number, enabled: boolean) {
  return {
    queryKey: communityKeys.listing(id),
    queryFn: () => api<ListingRef>(`/api/listings/${id}`),
    enabled: enabled && Number.isFinite(id),
    // Wystawiający się nie zmienia; tytuł i stan rzadko.
    staleTime: 5 * 60_000,
  };
}

export function useListingRef(id: number) {
  const api = useApi();
  const { online } = useOnline();
  return useQuery(listingQuery(api, id, online));
}

/** Ogłoszenia z listy rozmów: z nich wiadomo, przy których rozmowach jestem wystawiającym. */
export function useListingRefs(ids: number[]) {
  const api = useApi();
  const { online } = useOnline();
  return useQueries({
    queries: ids.map((id) => listingQuery(api, id, online)),
    combine: (results) => {
      const map = new Map<number, ListingRef>();
      for (const r of results) if (r.data) map.set(r.data.id, r.data);
      return map;
    },
  });
}

/**
 * Wiadomości rozmowy od najstarszej (ostatnie MAX_PAGE). `withUser` podaje tylko wystawiający.
 * Odświeżanie co 4 s, tylko gdy ekran jest aktywny.
 */
export function useChatMessages(listingId: number, withUser: string | null, enabled: boolean) {
  const api = useApi();
  const focused = useIsFocused();
  const { online, username } = useOnline();
  return useQuery({
    queryKey: communityKeys.chat(username, listingId, withUser),
    queryFn: async () => {
      const path = `/api/listings/${listingId}/messages`;
      const first = await api<Page<Message>>(path, { query: { with: withUser, limit: MAX_PAGE } });
      const offset = latestWindowOffset(first.total, MAX_PAGE);
      if (offset === 0) return first;
      return api<Page<Message>>(path, { query: { with: withUser, limit: MAX_PAGE, offset } });
    },
    enabled: online && enabled && Number.isFinite(listingId),
    refetchInterval: focused ? CHAT_POLL_MS : false,
    staleTime: 0,
  });
}

export function useSendMessage(listingId: number, to: string | null) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { username } = useOnline();
  return useMutation({
    mutationFn: (body: string) =>
      api<Message>(`/api/listings/${listingId}/messages`, {
        method: 'POST',
        json: to ? { body, to } : { body },
      }),
    onSuccess: (message) => {
      queryClient.setQueryData<Page<Message>>(communityKeys.chat(username, listingId, to), (old) =>
        old && !old.items.some((m) => m.id === message.id)
          ? { ...old, items: [...old.items, message], total: old.total + 1 }
          : old,
      );
      queryClient.invalidateQueries({ queryKey: ['community', 'chat'] });
      queryClient.invalidateQueries({ queryKey: ['community', 'conversations'] });
    },
  });
}

/** Wątki z filtrem tagu, wyszukiwaniem i sortowaniem; przy zmianie filtra zostaje poprzednia lista. */
export function useThreads(filters: ThreadFilters = {}, active = true) {
  const api = useApi();
  const { online } = useOnline();
  return useQuery({
    queryKey: communityKeys.threadList(filters),
    queryFn: () =>
      api<Page<ThreadSummary>>('/api/forum/threads', {
        query: { limit: MAX_PAGE, tag: filters.tag, q: filters.q?.trim(), sort: filters.sort ?? 'active' },
      }),
    enabled: online && active,
    placeholderData: keepPreviousData,
  });
}

/** Najpopularniejsze tagi wątków (filtry listy i podpowiedzi w formularzu). */
export function useForumTags(active = true) {
  const api = useApi();
  const { online } = useOnline();
  return useQuery({
    queryKey: communityKeys.forumTags,
    queryFn: () => api<TagCount[]>('/api/forum/tags', { query: { limit: 30 } }),
    enabled: online && active,
    staleTime: 60_000,
  });
}

export function useThread(id: number) {
  const api = useApi();
  const { online } = useOnline();
  return useQuery({
    queryKey: communityKeys.thread(id),
    queryFn: () => api<ThreadDetail>(`/api/forum/threads/${id}`),
    enabled: online && Number.isFinite(id),
    staleTime: 10_000,
  });
}

export function useCreateThread() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { title: string; content: string; tags: string[] }) =>
      api<ThreadDetail>('/api/forum/threads', { method: 'POST', json: data }),
    onSuccess: (thread) => {
      queryClient.setQueryData(communityKeys.thread(thread.id), thread);
      queryClient.invalidateQueries({ queryKey: communityKeys.threads });
      queryClient.invalidateQueries({ queryKey: communityKeys.forumTags });
    },
  });
}

/** Odpowiedź, edycja i usuwanie posta; po każdej zmianie odświeża wątek i listę wątków. */
export function usePostMutations(threadId: number) {
  const api = useApi();
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: communityKeys.thread(threadId) });
    queryClient.invalidateQueries({ queryKey: communityKeys.threads });
  };
  const add = useMutation({
    mutationFn: (content: string) =>
      api<Post>(`/api/forum/threads/${threadId}/posts`, { method: 'POST', json: { content } }),
    onSuccess: refresh,
  });
  const edit = useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) =>
      api<Post>(`/api/forum/posts/${id}`, { method: 'PATCH', json: { content } }),
    onSuccess: refresh,
  });
  // Usunięcie ostatniego posta usuwa wątek: wtedy odświeżamy tylko listę, ekran wątku się zamyka.
  const remove = useMutation({
    mutationFn: ({ id }: { id: number; lastPost: boolean }) =>
      api<void>(`/api/forum/posts/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, { lastPost }) => {
      if (lastPost) queryClient.invalidateQueries({ queryKey: communityKeys.threads });
      else refresh();
    },
  });
  return { add, edit, remove };
}
