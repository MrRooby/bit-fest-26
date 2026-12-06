/**
 * Elementy profilu (`profile()`, `person()`, profile.png): zwarta karta z kwadratowym awatarem
 * (inicjał nicka), opcjonalnym podtytułem i opcjonalną sekcją poziomu/szczegółów; rozwijana sekcja
 * z nagłówkiem i strzałką; linia `.listline`; karta-przycisk ogłoszenia.
 */
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';
import { Tag } from '@/ui/Tag';
import { UserAvatar } from '@/ui/UserAvatar';

import { formatPrice, LISTING_TYPE_LABELS } from '@/features/catalog/logic';

import type { PublicListing } from './api';
import { levelLabel, levelPointsLine } from './logic';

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
  avatarUrl?: string | null;
  onEditAvatar?: () => void;
  uploadingAvatar?: boolean;
  /** Opcjonalny krótki podtytuł pod nickiem. */
  subtitle?: string;
  level?: number;
  points?: number;
  /** Opcjonalne linie pod nickiem (np. od kiedy). */
  details?: string[];
  /** Opcjonalna treść pod poziomem. */
  children?: ReactNode;
};

export function ProfileCard({
  username,
  avatarUrl,
  onEditAvatar,
  uploadingAvatar,
  subtitle,
  level,
  points,
  details,
  children,
}: ProfileCardProps) {
  const { colors } = useAppTheme();
  const t = useT();
  const hasLevel = level != null && points != null;
  const hasExtra = hasLevel || !!children;
  const hasInfoLines = !!subtitle || (details != null && details.length > 0) || !!onEditAvatar;

  return (
    <Card>
      <View style={styles.head}>
        <UserAvatar
          username={username}
          avatarUrl={avatarUrl}
          size={60}
          onPress={onEditAvatar}
          loading={uploadingAvatar}
          showEditBadge={!!onEditAvatar}
          accessibilityLabel={onEditAvatar ? t('Zmień zdjęcie') : username}
        />
        <View style={styles.info}>
          <AppText raw bold style={[styles.name, !hasInfoLines && styles.nameOnly]}>
            {username}
          </AppText>
          {subtitle ? (
            <AppText raw variant="small" style={styles.subtitle}>
              {subtitle}
            </AppText>
          ) : null}
          {details?.map((line) => (
            <ListLine key={line} raw compact>
              {line}
            </ListLine>
          ))}
          {onEditAvatar ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Zmień zdjęcie')}
              disabled={uploadingAvatar}
              onPress={onEditAvatar}
              hitSlop={6}
              style={({ pressed }) => [styles.editLink, pressed && styles.collapsePressed]}
            >
              <AppText variant="meta" color={colors.accent} style={styles.editLinkText}>
                Zmień zdjęcie
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>
      {hasExtra ? <View style={[styles.divider, { borderTopColor: colors.line }]} /> : null}
      {hasLevel ? (
        <>
          <Tag label={levelLabel(level)} />
          <AppText variant="p">{levelPointsLine({ level, points })}</AppText>
        </>
      ) : null}
      {children}
    </Card>
  );
}

type CollapsibleSectionProps = {
  title: string;
  defaultExpanded?: boolean;
  children: ReactNode;
};

/** Zwinięta domyślnie sekcja: zajmuje minimalny pasek i montuje treść dopiero po rozwinięciu. */
export function CollapsibleSection({ title, defaultExpanded = false, children }: CollapsibleSectionProps) {
  const { colors } = useAppTheme();
  const t = useT();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <Card style={styles.collapseCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t(title)}
        onPress={() => setExpanded((prev) => !prev)}
        style={({ pressed }) => [styles.collapseHeader, pressed && styles.collapsePressed]}
      >
        <AppText bold style={styles.collapseTitle}>
          {title}
        </AppText>
        <Chevron size={18} color={colors.muted} />
      </Pressable>
      {expanded ? <View style={[styles.collapseBody, { borderTopColor: colors.line }]}>{children}</View> : null}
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  info: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, lineHeight: 22, marginBottom: 4 },
  nameOnly: { marginBottom: 0 },
  subtitle: { marginTop: 2 },
  editLink: { alignSelf: 'flex-start' },
  editLinkText: { marginTop: 2 },
  line: { paddingVertical: 10 },
  compactLine: { paddingVertical: 4 },
  lineText: { fontSize: 11, lineHeight: 17 },
  divider: { borderTopWidth: 1, marginVertical: 14 },
  collapseCard: { padding: 0 },
  collapseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  collapsePressed: { opacity: 0.75 },
  collapseTitle: { flex: 1, fontSize: 13 },
  collapseBody: { borderTopWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  listingTitle: { fontSize: 13, lineHeight: 18 },
});
