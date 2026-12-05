/**
 * Prosty Markdown instrukcji (jak `markdown()` w projekcie): nagłówki `#`, listy numerowane
 * i punktowane, akapity oraz **pogrubienie**. Reszta składni zostaje zwykłym tekstem.
 */

export type InlineSpan = { text: string; bold: boolean };

export type MarkdownBlock =
  | { type: 'heading'; level: number; spans: InlineSpan[] }
  | { type: 'ordered'; number: string; spans: InlineSpan[] }
  | { type: 'bullet'; spans: InlineSpan[] }
  | { type: 'paragraph'; spans: InlineSpan[] };

/** Dzieli tekst na fragmenty zwykłe i pogrubione (`**tekst**`). Niedomknięte `**` zostaje tekstem. */
export function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) spans.push({ text: text.slice(last, match.index), bold: false });
    spans.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) spans.push({ text: text.slice(last), bold: false });
  return spans;
}

/** Bloki do wyświetlenia. Kolejne linie zwykłego tekstu łączą się w jeden akapit. */
export function parseMarkdown(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', spans: parseInline(paragraph.join('\n')) });
      paragraph = [];
    }
  };

  for (const rawLine of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', level: heading[1].length, spans: parseInline(heading[2].trim()) });
      continue;
    }
    const ordered = /^(\d+)[.)]\s+(.+)$/.exec(line);
    if (ordered) {
      flush();
      blocks.push({ type: 'ordered', number: ordered[1], spans: parseInline(ordered[2]) });
      continue;
    }
    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      flush();
      blocks.push({ type: 'bullet', spans: parseInline(bullet[1]) });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}
