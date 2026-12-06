/** Skaner z kaczką i workiem (z „Zrób zdjęcie” na Home). */
import { ScannerView } from '@/features/scanner/ScannerView';
import { DeskScanner } from '@/desk/screens/Scanner';
import { useWideLayout } from '@/navigation/useWideLayout';

function PhoneScannerScreen() {
  return <ScannerView />;
}

export default function ScannerScreen() {
  return useWideLayout() ? <DeskScanner /> : <PhoneScannerScreen />;
}
