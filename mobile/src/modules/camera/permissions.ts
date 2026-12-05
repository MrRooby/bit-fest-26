/**
 * Uprawnienie do aparatu.
 *
 * Galeria nie wymaga uprawnień (systemowy Photo Picker). Na Androidzie < 10 `launchCameraAsync`
 * sam dopyta o WRITE_EXTERNAL_STORAGE, więc tutaj obsługujemy tylko CAMERA.
 */
import { Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import type { CameraPermission } from './types';

type PermissionLike = { granted: boolean; canAskAgain: boolean };

export function toCameraPermission(response: PermissionLike): CameraPermission {
  if (response.granted) return 'granted';
  return response.canAskAgain ? 'denied' : 'blocked';
}

/** Aktualny stan bez pytania użytkownika (np. po powrocie z ustawień). */
export async function getCameraPermission(): Promise<CameraPermission> {
  return toCameraPermission(await ImagePicker.getCameraPermissionsAsync());
}

/**
 * Pyta o uprawnienie, jeśli to jeszcze możliwe.
 * `blocked` = system nie pokaże już okna, GUI powinno zaproponować `openAppSettings()`.
 */
export async function ensureCameraPermission(): Promise<CameraPermission> {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted || !current.canAskAgain) return toCameraPermission(current);
  return toCameraPermission(await ImagePicker.requestCameraPermissionsAsync());
}

export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}
