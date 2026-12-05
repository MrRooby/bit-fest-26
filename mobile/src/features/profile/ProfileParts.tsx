/**
 * Elementy profilu z projektu (`profile()`, `person()`, profile.png): karta z kwadratowym awatarem
 * (inicjał nicka, backend nie ma zdjęć profilowych), liniami `.listline`, kreską `.divider`,
 * znacznikiem poziomu i linią „Poziom 04 · 1 280 punktów”; karta-przycisk ogłoszenia.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Tag } from '@/ui/Tag';

import { formatPrice, LISTING_TYPE_LABELS } from '@/features/catalog/logic';

import type { PublicListing } from './api';
import { initial, levelLabel, levelPointsLine } from './logic';

/** Linia `.listline`: tekst 11 px z dolną kreską. */
export function ListLine({ children, raw, last, compact }: { children: string; raw?: boolean; last?: boolean; compact?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        compact ? styles.compactLine : styles.line,
        !last && { borderBottomWidth: 1, borderBottomColor: colors.line },
      ]}
    >
      <AppText raw={raw} style={styles.lineText}>
        {children}
      </AppText>
    </View>
  );
}

type ProfileCardProps = {
  username: string;
  level: number;
  points: number;
  /** Linie pod nickiem (np. e-mail, od kiedy). */
  details: string[];
  /** Treść pod poziomem (np. historia punktów). */
  children?: ReactNode;
};

export function ProfileCard({ username, level, points, details, children }: ProfileCardProps) {
  const { colors } = useAppTheme();
  return (
    <Card>
      <View style={styles.head}>
        <View style={[styles.avatar, { borderColor: colors.accent, backgroundColor: colors.highlight }]}>
          <AppText raw color={colors.accent} style={styles.letter}>
            {initial(username)}
          </AppText>
        </View>
        <View style={styles.info}>
          <AppText raw bold style={styles.name}>
            {username}
          </AppText>
          {details.map((line) => (
            <ListLine key={line} raw compact>
              {line}
            </ListLine>
          ))}
        </View>
      </View>
      <View style={[styles.divider, { borderTopColor: colors.line }]} />
      <Tag label={levelLabel(level)} />
      <AppText variant="p">{levelPointsLine({ level, points })}</AppText>
      {children}
    </Card>
  );
}

/** Ogłoszenie jako `.card-button`: `Tytuł →`, typ i cena. */
export function ListingButton({ listing, onPress }: { listing: PublicListing; onPress: () => void }) {
  const t = useT();
  const price = listing.type === 'sell' ? ` · ${formatPrice(listing.price)}` : '';
  return (
    <Card onPress={onPress} accessibilityLabel={listing.title}>
      <AppText raw style={styles.listingTitle}>{`${listing.title} →`}</AppText>
      <AppText raw variant="meta">{`${t(LISTING_TYPE_LABELS[listing.type])}${price}`}</AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  avatar: { width: 82, height: 82, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  letter: { fontSize: 36, lineHeight: 44 },
  info: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, lineHeight: 22, marginBottom: 4 },
  line: { paddingVertical: 10 },
  compactLine: { paddingVertical: 4 },
  lineText: { fontSize: 11, lineHeight: 17 },
  divider: { borderTopWidth: 1, marginVertical: 20 },
  listingTitle: { fontSize: 13, lineHeight: 18 },
});
