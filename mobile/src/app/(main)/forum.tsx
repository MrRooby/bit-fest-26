/** Forum: lista wątków (PC i telefon; na telefonie z przełącznikiem na Czat). */
import { DeskForum } from '@/desk/screens/Forum';
import { useWideLayout } from '@/navigation/useWideLayout';

import { PhoneForumScreen } from './community';

export default function ForumRoute() {
  return useWideLayout() ? <DeskForum /> : <PhoneForumScreen initialMode="forum" />;
}
