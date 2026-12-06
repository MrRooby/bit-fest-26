/** Kwadratowy awatar `.chat-avatar` z projektu: zdjęcie z profilu albo inicjał nicka w ramce akcentu. */
import { UserAvatar } from '@/ui/UserAvatar';

export function ChatAvatar({ username }: { username: string }) {
  return <UserAvatar username={username} size={46} />;
}
