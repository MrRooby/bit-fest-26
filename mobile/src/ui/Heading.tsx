/** Nagłówek ekranu z projektu: `h1` i opcjonalny opis pod spodem. */
import { AppText } from './AppText';

type Props = { title: string; description?: string; raw?: boolean };

export function Heading({ title, description, raw }: Props) {
  return (
    <>
      <AppText variant="h1" raw={raw} accessibilityRole="header">
        {title}
      </AppText>
      {/* W CSS marginesy h1 i p się zlewają (10 px); w RN się sumują, więc opis bez górnego. */}
      {description ? (
        <AppText variant="p" style={{ marginTop: 0 }}>
          {description}
        </AppText>
      ) : null}
    </>
  );
}
