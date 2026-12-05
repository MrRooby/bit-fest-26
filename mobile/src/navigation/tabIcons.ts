/** Ikony zakładek (wspólne dla dolnej nawigacji i lewego paska w szerokim układzie). */
import { LayoutGrid, MapPin, Package, User, Users } from 'lucide-react-native';
import type { ComponentType } from 'react';

import type { TabId } from './tabs';

export const TAB_ICONS: Record<TabId, ComponentType<{ size?: number; color?: string }>> = {
  catalog: LayoutGrid,
  stock: Package,
  market: MapPin,
  community: Users,
  profile: User,
};
