/** Podświetlona zakładka (wspólna dla dolnej nawigacji i lewego paska w szerokim układzie). */
import { usePathname, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { tabForPath, type TabDef, type TabId } from './tabs';

export type ActiveTab = { active: TabId | null; select: (tab: TabDef) => void };

export function useActiveTab(): ActiveTab {
  const router = useRouter();
  const pathname = usePathname();
  const active = tabForPath(pathname);

  const select = useCallback(
    (tab: TabDef) => {
      router.navigate(tab.href);
    },
    [router],
  );

  return { active, select };
}
