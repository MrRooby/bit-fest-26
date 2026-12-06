/** Crafting (tylko PC): craft miesiąca i projekty dopasowane do zapasu. Na telefonie: Społeczność. */
import { Redirect } from 'expo-router';

import { DeskCrafting } from '@/desk/screens/Crafting';
import { useWideLayout } from '@/navigation/useWideLayout';

export default function CraftingRoute() {
  return useWideLayout() ? <DeskCrafting /> : <Redirect href="/community" />;
}
