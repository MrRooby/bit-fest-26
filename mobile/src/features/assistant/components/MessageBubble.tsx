/**
 * Dymek czatu z kaczką (`.chat-bubble` z projektu): mój po prawej, kaczki po lewej.
 * Przy odpowiedzi: ostrzeżenia bezpieczeństwa nad treścią i źródła z bazy pod nią.
 */
import { useRouter, type Href } from 'expo-router';
import { BookOpen, Box, Cpu, ExternalLink, Package, TriangleAlert } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { openDocUrl } from '@/modules/docs/openDocUrl';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { sourceHref } from '../logic';
import type { AssistantSource, ChatMessage } from '../types';
import { ChatMarkdown } from './ChatMarkdown';

const SOURCE_ICONS = {
  component: Cpu,
  device: Box,
  instruction: BookOpen,
  inventory_item: Package,
} as const;

function SourceRow({ source }: { source: AssistantSource }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const href = sourceHref(source);
  const Icon = SOURCE_ICONS[source.type] ?? Cpu;
  return (
    <View style={[styles.source, { borderTopColor: colors.line }]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={source.title}
        disabled={!href}
        hitSlop={4}
        onPress={() => href && router.push(href as Href)}
        style={({ pressed }) => [styles.sourceMain, pressed && styles.pressed]}
      >
        <Icon size={14} color={colors.accent} />
        <AppText raw numberOfLines={2} color={href ? colors.accent : colors.text} style={styles.sourceTitle}>
          {source.title}
        </AppText>
      </Pressable>
      {source.url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Dokumentacja"
          hitSlop={8}
          onPress={() => void openDocUrl(source.url)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <ExternalLink size={14} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

type Props = { message: ChatMessage; me: string; animate: boolean };

export const MessageBubble = memo(function MessageBubble({ message, me, animate }: Props) {
  const { colors } = useAppTheme();
  const mine = message.role === 'user';
  const warnings = message.warnings ?? [];
  const sources = message.sources ?? [];

  return (
    <Animated.View
      entering={animate ? FadeInDown.duration(260) : undefined}
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', borderColor: message.failed ? colors.red : colors.accent, backgroundColor: colors.highlight }
          : { alignSelf: 'flex-start', borderColor: colors.line, backgroundColor: colors.panel },
      ]}
    >
      {mine ? (
        <AppText bold raw color={colors.accent} style={styles.head}>
          {me}
        </AppText>
      ) : (
        <AppText bold color={colors.accent} style={styles.head}>
          Naczelny Złomiarz
        </AppText>
      )}

      {warnings.map((warning, i) => (
        <View key={i} style={[styles.warning, { borderColor: colors.red }]} accessibilityRole="alert">
          <TriangleAlert size={14} color={colors.red} />
          <AppText raw color={colors.red} style={styles.warningText}>
            {warning}
          </AppText>
        </View>
      ))}

      {message.welcome ? (
        <AppText style={styles.body}>{message.text}</AppText>
      ) : mine ? (
        <AppText raw selectable style={styles.body}>
          {message.text}
        </AppText>
      ) : (
        <ChatMarkdown source={message.text} />
      )}

      {message.failed ? (
        <AppText variant="small" color={colors.red} style={styles.failed}>
          Bez odpowiedzi
        </AppText>
      ) : null}

      {sources.length ? (
        <View style={styles.sources}>
          <AppText variant="small" style={styles.sourcesHead}>
            Źródła z bazy
          </AppText>
          {sources.map((source) => (
            <SourceRow key={`${source.type}-${source.id}`} source={source} />
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  bubble: { maxWidth: '86%', marginVertical: 9, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1 },
  head: { fontSize: 10, marginBottom: 5 },
  body: { fontSize: 12, lineHeight: 18 },
  warning: { flexDirection: 'row', gap: 6, borderWidth: 1, padding: 7, marginBottom: 8, alignItems: 'flex-start' },
  warningText: { flex: 1, fontSize: 11, lineHeight: 16 },
  failed: { marginTop: 6 },
  sources: { marginTop: 10 },
  sourcesHead: { textTransform: 'uppercase', marginBottom: 2 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, paddingVertical: 7 },
  sourceMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  sourceTitle: { flex: 1, fontSize: 11, lineHeight: 15 },
  pressed: { opacity: 0.7 },
});
