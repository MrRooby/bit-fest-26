/** Treść instrukcji w Markdown (parser z katalogu), w kolorach widoku PC jak `.md` w atrapie. */
import { StyleSheet, View } from 'react-native';

import { parseMarkdown, type InlineSpan } from '@/features/catalog/markdown';

import { useDesk } from '../theme/useDesk';
import { Txt } from './kit';

function Spans({ spans, size, color, bold }: { spans: InlineSpan[]; size: number; color?: string; bold?: boolean }) {
  return (
    <>
      {spans.map((s, i) => (
        <Txt key={i} size={size} bold={bold || s.bold} color={color}>
          {s.text}
        </Txt>
      ))}
    </>
  );
}

export function DeskMarkdown({ source, size = 17 }: { source: string; size?: number }) {
  const c = useDesk();
  const blocks = parseMarkdown(source);
  return (
    <View style={[st.box, { borderColor: c.line, backgroundColor: c.panel }]}>
      {blocks.map((b, i) => {
        if (b.type === 'heading') {
          return (
            <Txt key={i} bold caps size={15} color={c.accent} style={st.h}>
              <Spans spans={b.spans} size={15} color={c.accent} bold />
            </Txt>
          );
        }
        if (b.type === 'ordered' || b.type === 'bullet') {
          return (
            <View key={i} style={st.li}>
              <View style={st.marker}>
                {b.type === 'ordered' ? (
                  <Txt bold size={size} color={c.content}>{`${b.number}.`}</Txt>
                ) : (
                  <View style={[st.dot, { backgroundColor: c.content, marginTop: Math.round(size * 0.6) }]} />
                )}
              </View>
              <Txt size={size} style={{ flex: 1 }}>
                <Spans spans={b.spans} size={size} />
              </Txt>
            </View>
          );
        }
        return (
          <Txt key={i} size={size} style={st.p}>
            <Spans spans={b.spans} size={size} />
          </Txt>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderWidth: 1, paddingTop: 8, paddingBottom: 20, paddingHorizontal: 30, gap: 6 },
  h: { marginTop: 18, marginBottom: 4 },
  li: { flexDirection: 'row', gap: 8 },
  marker: { width: 22, alignItems: 'flex-end', paddingRight: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  p: { marginTop: 8 },
});
