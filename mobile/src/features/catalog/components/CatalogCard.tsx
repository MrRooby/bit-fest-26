/** Karta komponentu lub urządzenia z miniaturą (pierwsze zdjęcie z `/api/images`) i rangą zaufania. */
import { useRouter } from 'expo-router';

import { imageUri, useItemImages } from '@/api/images';
import { useSettings } from '@/settings/SettingsProvider';
import { ItemCard } from '@/ui/ItemCard';
import { TrustBadge } from '@/ui/TrustBadge';
import type { TrustRank } from '@/ui/trust';

type Props = {
  type: 'component' | 'device';
  id: number;
  title: string;
  meta?: string | null;
  extra?: string | null;
  rank?: TrustRank;
};

export function CatalogCard({ type, id, title, meta, extra, rank }: Props) {
  const router = useRouter();
  const { settings } = useSettings();
  const images = useItemImages(type, id);
  const first = images.data?.items[0];
  return (
    <ItemCard
      title={title}
      meta={meta}
      extra={extra}
      imageUri={first ? imageUri(settings.serverUrl, first) : null}
      tags={rank ? <TrustBadge rank={rank} /> : undefined}
      onPress={() => router.push(`/${type}/${id}`)}
    />
  );
}
