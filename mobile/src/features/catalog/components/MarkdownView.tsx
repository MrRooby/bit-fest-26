/** Treść instrukcji w Markdown: bloki z `parseMarkdown` w stylu `.listline` z projektu. */
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { parseMarkdown, type InlineSpan } from '../markdown';

function Spans({ spans, bold, color }: { spans: InlineSpan[]; bold?: boolean; color?: string }) {
  return (
    <>
      {spans.map((span, i) => (
        <AppText key={i} raw bold={bold || span.bold} color={color} style={styles.text}>
          {span.text}
        </AppText>
      ))}
    </>
  );
}

export function MarkdownView({ source }: { source: string }) {
  const { colors } = useAppTheme();
  const blocks = parseMarkdown(source);
  if (blocks.length === 0) return null;
  return (
    <View>
      {blocks.map((block, i) => {
        const border = i < blocks.length - 1 ? { borderBottomWidth: 1, borderBottomColor: colors.line } : null;
        switch (block.type) {
          case 'heading':
            return (
              <View key={i} style={[styles.line, border]}>
                <AppText raw bold color={colors.accent} style={styles.text} accessibilityRole="header">
                  <Spans spans={block.spans} bold color={colors.accent} />
                </AppText>
              </View>
            );
          case 'ordered':
          case 'bullet':
            return (
              <View key={i} style={[styles.line, styles.row, border]}>
                <AppText raw bold color={colors.accent} style={[styles.text, styles.marker]}>
                  {block.type === 'ordered' ? `${block.number}.` : '-'}
                </AppText>
                <AppText raw style={[styles.text, styles.flex]}>
                  <Spans spans={block.spans} />
                </AppText>
              </View>
            );
          default:
            return (
              <View key={i} style={[styles.line, border]}>
                <AppText raw style={styles.text}>
                  <Spans spans={block.spans} />
                </AppText>
              </View>
            );
        }
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { paddingVertical: 10 },
  row: { flexDirection: 'row', gap: 8 },
  marker: { minWidth: 18 },
  flex: { flex: 1 },
  text: { fontSize: 11, lineHeight: 17 },
});
