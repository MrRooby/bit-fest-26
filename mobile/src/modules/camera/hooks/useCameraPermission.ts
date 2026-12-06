/**
 * Stan uprawnienia do aparatu dla GUI. Odświeża się po powrocie aplikacji na pierwszy plan,
 * bo użytkownik mógł zmienić uprawnienie w ustawieniach systemu.
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { ensureCameraPermission, getCameraPermission, openAppSettings } from '../permissions';
import type { CameraPermission } from '../types';

export function useCameraPermission() {
  const [permission, setPermission] = useState<CameraPermission | null>(null);

  const refresh = useCallback(async () => {
    const next = await getCameraPermission();
    setPermission(next);
    return next;
  }, []);

  const request = useCallback(async () => {
    const next = await ensureCameraPermission();
    setPermission(next);
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    const load = () =>
      getCameraPermission().then((next) => {
        if (active) setPermission(next);
      });
    void load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return {
    /** `null` przed pierwszym odczytem. */
    permission,
    request,
    refresh,
    /** Dla `blocked`: system nie pokaże już okna z prośbą. */
    openSettings: openAppSettings,
  };
}
