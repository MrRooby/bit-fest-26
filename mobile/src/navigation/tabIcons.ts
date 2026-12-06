/** Ikony zakładek (wspólne dla dolnej nawigacji i lewego paska w szerokim układzie). */
import { LayoutGrid, MapPin, MessageSquare, Package, Wrench } from 'lucide-react-native';
import type { ComponentType } from 'react';

import type { TabId } from './tabs';

export const TAB_ICONS: Record<TabId, ComponentType<{ size?: number; color?: string }>> = {
  market: MapPin,
  stock: Package,
  crafting: Wrench,
  catalog: LayoutGrid,
  forum: MessageSquare,
};
