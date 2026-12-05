import { StatusBar } from 'expo-status-bar';

// Tymczasowo: roboczy ekran testowy modułu aparatu, do zastąpienia przez nawigację i ekrany GUI.
import CameraDebugScreen from './src/dev/CameraDebugScreen';

export default function App() {
  return (
    <>
      <CameraDebugScreen />
      <StatusBar style="auto" />
    </>
  );
}
