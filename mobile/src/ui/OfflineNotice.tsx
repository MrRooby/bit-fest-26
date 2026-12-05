/** Komunikat z projektu dla ekranów wymagających serwera w trybie offline. */
import { AppText } from './AppText';
import { Card } from './Card';

export function OfflineNotice() {
  return (
    <Card notice>
      <AppText bold>POŁĄCZENIE WYMAGANE</AppText>
      <AppText variant="p">
        Ten ekran potrzebuje serwera. Włącz tryb online w Ustawieniach. Katalog i pobrane instrukcje pozostają dostępne.
      </AppText>
    </Card>
  );
}
