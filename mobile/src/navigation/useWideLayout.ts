/** Szeroki układ (kokpit) od 1024 px szerokości okna; poniżej `null` = układ telefonu. */
import { useWindowDimensions } from 'react-native';

import { deskLayout, type DeskLayout } from '@/features/desk/logic';

export function useWideLayout(): DeskLayout | null {
  const { width } = useWindowDimensions();
  return deskLayout(width);
}
