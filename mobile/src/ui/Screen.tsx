/** Obszar treści ekranu (`main` z projektu): przewijany, z marginesami 19/18/28. */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { SPACE } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';

type Props = {
  children: ReactNode;
  /** Bez przewijania (np. czat z własną listą). */
  fixed?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
};

export function Screen({ children, fixed, refreshing, onRefresh }: Props) {
  const { colors } = useAppTheme();
  const content = fixed ? (
    <View style={[styles.fixed, { backgroundColor: colors.bg }]}>{children}</View>
  ) : (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressBackgroundColor={colors.panel}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {content}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingTop: SPACE.screenTop,
    paddingHorizontal: SPACE.screenX,
    paddingBottom: SPACE.screenBottom,
  },
  fixed: {
    flex: 1,
    paddingTop: SPACE.screenTop,
    paddingHorizontal: SPACE.screenX,
    paddingBottom: 12,
  },
});
