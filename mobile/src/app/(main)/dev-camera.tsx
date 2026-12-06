/** Roboczy ekran Kamila do testu aparatu na telefonie (tylko w wersji deweloperskiej). */
import { Redirect } from 'expo-router';

import CameraDebugScreen from '@/dev/CameraDebugScreen';

export default function DevCameraScreen() {
  if (!__DEV__) return <Redirect href="/" />;
  return <CameraDebugScreen />;
}
