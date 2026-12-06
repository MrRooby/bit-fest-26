/** Rozmowy przy ogłoszeniach (PC): lista i otwarta rozmowa. Na telefonie: Społeczność. */
import { Redirect, useLocalSearchParams } from 'expo-router';

import { DeskConversations } from '@/desk/screens/Conversations';
import { useWideLayout } from '@/navigation/useWideLayout';

export default function ConversationsRoute() {
  const params = useLocalSearchParams<{ listing?: string; with?: string }>();
  if (!useWideLayout()) return <Redirect href="/community" />;
  return <DeskConversations listingId={params.listing ? Number(params.listing) : undefined} withUser={params.with} />;
}
