/** Odpowiedź asystenta w Markdown (pogrubienia, listy, nagłówki) w zwartym układzie dymka. */
import { StyleSheet, View } from 'react-native';

import { parseMarkdown, type InlineSpan } from '@/features/catalog/markdown';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

function Spans({ spans }: { spans: InlineSpan[] }) {
  return (
    <>
      {spans.map((span, i) => (
        <AppText key={i} raw bold={span.bold} style={styles.text}>
          {span.text}
        </AppText>
      ))}
    </>
  );
}

export function ChatMarkdown({ source }: { source: string }) {
  const { colors } = useAppTheme();
  const blocks = parseMarkdown(source);
  return (
    <View style={styles.wrap}>
      {blocks.map((block, i) => {
        if (block.type === 'heading') {
          return (
            <AppText key={i} raw bold color={colors.accent} style={styles.text} accessibilityRole="header">
              <Spans spans={block.spans} />
            </AppText>
          );
        }
        if (block.type === 'ordered' || block.type === 'bullet') {
          return (
            <View key={i} style={styles.row}>
              <AppText raw bold color={colors.accent} style={[styles.text, styles.marker]}>
                {block.type === 'ordered' ? `${block.number}.` : '-'}
              </AppText>
              <AppText raw selectable style={[styles.text, styles.flex]}>
                <Spans spans={block.spans} />
              </AppText>
            </View>
          );
        }
        return (
          <AppText key={i} raw selectable style={styles.text}>
            <Spans spans={block.spans} />
          </AppText>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  marker: { minWidth: 16 },
  flex: { flex: 1 },
  text: { fontSize: 12, lineHeight: 18 },
});
