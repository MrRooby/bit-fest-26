/**
 * Tymczasowa treść ekranu, który powstaje w kolejnym etapie planu
 * (docs/mobile/plan_frontend.md). Nagłówek i opis są już docelowe, z projektu.
 */
import { useSettings } from '@/settings/SettingsProvider';

import { AppText } from './AppText';
import { Card } from './Card';
import { Heading } from './Heading';
import { OfflineNotice } from './OfflineNotice';
import { Screen } from './Screen';

type Props = {
  title: string;
  description?: string;
  stage: number;
  /** Ekran wymaga serwera: w trybie offline pokazuje komunikat z projektu. */
  requiresServer?: boolean;
};

export function StagePlaceholder({ title, description, stage, requiresServer }: Props) {
  const { settings } = useSettings();
  return (
    <Screen>
      <Heading title={title} description={description} />
      {requiresServer && settings.offline ? (
        <OfflineNotice />
      ) : (
        <Card notice>
          <AppText variant="p">{`Ten ekran powstaje w etapie ${stage} planu frontendu.`}</AppText>
        </Card>
      )}
    </Screen>
  );
}
