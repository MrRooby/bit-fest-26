import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { DEFAULT_SETTINGS, FIXED_SERVER_URL, loadSettings, saveSettings, type Settings } from './settings';

type SettingsContextValue = {
  settings: Settings;
  /** `false`, dopóki ustawienia nie zostały odczytane z telefonu. */
  loaded: boolean;
  update: (changes: Partial<Settings>) => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const latest = useRef(settings);

  useEffect(() => {
    let active = true;
    loadSettings().then((stored) => {
      if (!active) return;
      latest.current = stored;
      setSettings(stored);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const update = useCallback((changes: Partial<Settings>) => {
    const next = { ...latest.current, ...changes, serverUrl: FIXED_SERVER_URL };
    latest.current = next;
    setSettings(next);
    saveSettings(next).catch(() => {
      // Zapis się nie udał (np. brak miejsca); ustawienie działa do zamknięcia aplikacji.
    });
  }, []);

  const value = useMemo(() => ({ settings, loaded, update }), [settings, loaded, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings poza SettingsProvider');
  return value;
}
