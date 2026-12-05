/** Podświetlona zakładka (wspólna dla dolnej nawigacji i lewego paska w szerokim układzie). */
import { usePathname, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { DEFAULT_TAB, tabForPath, type TabDef, type TabId } from './tabs';

export type ActiveTab = { active: TabId; select: (tab: TabDef) => void };

export function useActiveTab(): ActiveTab {
  const router = useRouter();
  const pathname = usePathname();
  // Zakładka zależy od poprzedniej, więc trzymamy ją w stanie i poprawiamy przy zmianie ścieżki
  // (wzorzec „aktualizacja stanu przy zmianie propsa” z dokumentacji React, bez efektu).
  const [state, setState] = useState<{ path: string; tab: TabId }>(() => ({
    path: pathname,
    tab: tabForPath(pathname, DEFAULT_TAB),
  }));
  if (state.path !== pathname) {
    setState({ path: pathname, tab: tabForPath(pathname, state.tab) });
  }
  const active = state.path === pathname ? state.tab : tabForPath(pathname, state.tab);

  const select = useCallback(
    (tab: TabDef) => {
      setState({ path: pathname, tab: tab.id });
      router.navigate(tab.href);
    },
    [pathname, router],
  );

  return { active, select };
}
