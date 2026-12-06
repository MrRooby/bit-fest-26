/** Zdjęcia profilowe po nicku: jedna lista `/api/users` (wspólna pamięć zapytań) zamiast zapytania na kartę. */
import { useSettings } from '@/settings/SettingsProvider';
import { useUsers } from '@/features/market/api';

export function useAvatarUri(username: string | null | undefined): string | null {
  const { settings } = useSettings();
  const users = useUsers();
  if (!username || !settings.serverUrl) return null;
  const found = users.data?.items.find((u) => u.username.toLowerCase() === username.toLowerCase()) as
    | { avatar_url?: string | null }
    | undefined;
  return found?.avatar_url ? `${settings.serverUrl}${found.avatar_url}` : null;
}
