/** Czat z AI Kaczką (z kafelka na Home). */
import { DuckChatView } from '@/features/assistant/DuckChatView';
import { Redirect } from 'expo-router';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneDuckChatScreen() {
  return <DuckChatView />;
}

export default function DuckChatScreen() {
  return useWideLayout() ? <Redirect href="/" /> : <PhoneDuckChatScreen />;
}
