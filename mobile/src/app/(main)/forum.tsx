/** Forum (tylko PC): lista wątków. Na telefonie: Społeczność. */
import { Redirect } from 'expo-router';

import { DeskForum } from '@/desk/screens/Forum';
import { useWideLayout } from '@/navigation/useWideLayout';

export default function ForumRoute() {
  return useWideLayout() ? <DeskForum /> : <Redirect href="/community" />;
}
