/** Rozmowy przy ogłoszeniach (PC): lista i otwarta rozmowa. Na telefonie: Społeczność. */
import { Redirect } from 'expo-router';

import { DeskConversations } from '@/desk/screens/Conversations';
import { useWideLayout } from '@/navigation/useWideLayout';

export default function ConversationsRoute() {
  return useWideLayout() ? <DeskConversations /> : <Redirect href="/community" />;
}
