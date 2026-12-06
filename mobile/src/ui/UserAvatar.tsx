/**
 * Kwadratowy awatar użytkownika: zdjęcie z serwera (`RemoteImage`) albo inicjał nicka w ramce akcentu.
 * Gdy `avatarUrl === undefined`, korzysta z cache `/api/users` (`useUsers`), dzięki czemu
 * widoki bez własnego pola `avatar_url` (np. czat) wyświetlają awatary automatycznie.
 */
import { Camera } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useUsers } from '@/features/market/api';
import { useSettings } from '@/settings/SettingsProvider';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { RemoteImage } from '@/ui/RemoteImage';

export type UserAvatarProps = {
  username: string;
  avatarUrl?: string | null;
  size?: number;
  onPress?: () => void;
  loading?: boolean;
  showEditBadge?: boolean;
  accessibilityLabel?: string;
};

type AvatarFrameProps = Omit<UserAvatarProps, 'avatarUrl'> & {
  resolvedUrl: string | null | undefined;
};

function initialLetter(username: string): string {
  return Array.from(username.trim())[0]?.toLocaleUpperCase('pl') ?? '?';
}

function AvatarFrame({
  username,
  resolvedUrl,
  size = 46,
  onPress,
  loading = false,
  showEditBadge = false,
  accessibilityLabel,
}: AvatarFrameProps) {
  const { colors } = useAppTheme();
  const { settings } = useSettings();
  const label = accessibilityLabel ?? username;
  const uri =
    !settings.offline && settings.serverUrl && typeof resolvedUrl === 'string' && resolvedUrl.length > 0
      ? `${settings.serverUrl}${resolvedUrl}`
      : null;

  const box = (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderColor: colors.accent,
          backgroundColor: colors.highlight,
        },
      ]}
    >
      {uri ? (
        <RemoteImage uri={uri} style={StyleSheet.absoluteFill} accessibilityLabel={label} />
      ) : (
        <AppText
          raw
          color={colors.accent}
          style={{ fontSize: Math.round(size * 0.42), lineHeight: Math.round(size * 0.52) }}
        >
          {initialLetter(username)}
        </AppText>
      )}
      {loading ? (
        <View style={[StyleSheet.absoluteFill, styles.loadingOverlay]}>
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : null}
      {showEditBadge && !loading ? (
        <View style={[styles.badge, { backgroundColor: colors.bg, borderColor: colors.accent }]}>
          <Camera size={12} color={colors.accent} />
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return box;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {box}
    </Pressable>
  );
}

function UserAvatarWithLookup(props: UserAvatarProps) {
  const users = useUsers();
  const target = props.username.trim().toLowerCase();
  const found = users.data?.items.find((u) => u.username.trim().toLowerCase() === target);
  const resolvedUrl = (found as { avatar_url?: string | null } | undefined)?.avatar_url ?? null;
  return <AvatarFrame {...props} resolvedUrl={resolvedUrl} />;
}

export function UserAvatar(props: UserAvatarProps) {
  if (props.avatarUrl === undefined) {
    return <UserAvatarWithLookup {...props} />;
  }
  return <AvatarFrame {...props} resolvedUrl={props.avatarUrl} />;
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  loadingOverlay: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    borderWidth: 1,
    padding: 3,
  },
  pressed: { opacity: 0.75 },
});
