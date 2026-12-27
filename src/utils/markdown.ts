export interface ParsedWikiLink {
  raw: string;
  target: string;
  alias: string;
  index: number;
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineToken[] }
  | { type: 'italic'; children: InlineToken[] }
  | { type: 'strike'; children: InlineToken[] }
  | { type: 'underline'; children: InlineToken[] }
  | { type: 'highlight'; children: InlineToken[] }
  | { type: 'styled'; styleKind: 'color' | 'bg'; color: string; children: InlineToken[] }
  | { type: 'code'; value: string }
  | { type: 'wikilink'; target: string; alias: string }
  | { type: 'tag'; tag: string }
  | { type: 'link'; label: string; url: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string; line: number }
  | { type: 'paragraph'; text: string; line: number }
  | { type: 'code'; language: string; code: string; line: number }
  | { type: 'blockquote'; lines: string[]; line: number }
  | { type: 'hr'; line: number }
  | {
      type: 'list';
      ordered: boolean;
      items: ListItem[];
      line: number;
    }
  | { type: 'table'; headers: string[]; rows: string[][]; line: number };

export interface ListItem {
  text: string;
  line: number;
  indent: number;
  task?: boolean;
  checked?: boolean;
}

/**
 * Remove fenced code blocks and inline code spans before scanning for wiki-links or tags,
 * preserving line numbers for backlink context snippets.
 */
export function stripCodeForScanning(markdown: string): string {
  const lines = markdown.split('\n');
  let inFence = false;
  let fenceChar = '';
  const cleaned: string[] = [];

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
        cleaned.push('');
        continue;
      }
      if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
        cleaned.push('');
        continue;
      }
    }

    if (inFence) {
      cleaned.push('');
      continue;
    }

    // Replace inline code spans with spaces of equal length
    cleaned.push(line.replace(/`[^`\n]+`/g, (m) => ' '.repeat(m.length)));
  }

  return cleaned.join('\n');
}

export function extractWikiLinks(markdown: string): ParsedWikiLink[] {
  const scanned = stripCodeForScanning(markdown);
  const regex = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;
  const results: ParsedWikiLink[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(scanned)) !== null) {
    const target = match[1].trim();
    if (!target) continue;
    const alias = (match[2] ?? match[1]).trim();
    results.push({
      raw: match[0],
      target,
      alias: alias || target,
      index: match.index,
    });
  }

  return results;
}

export function extractTags(markdown: string): string[] {
  const scanned = stripCodeForScanning(markdown);
  // Exclude markdown headings (# Heading), URL fragments (http://...#frag), and pure numeric IDs
  const regex = /(^|[\s([,;:])#([a-zA-Z][a-zA-Z0-9_/-]*)/gm;
  const tags = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(scanned)) !== null) {
    const tag = match[2].toLowerCase();
    if (tag.length > 0) {
      tags.add(tag);
    }
  }

  return Array.from(tags).sort();
}

export function countWords(markdown: string): number {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~>#[\]()|]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let i = 0;
  let buffer = '';

  const flushBuffer = () => {
    if (buffer) {
      tokens.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (i < text.length) {
    // 1. Inline code
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end !== -1) {
        flushBuffer();
        tokens.push({ type: 'code', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2. Wiki-link [[Target]] or [[Target|Alias]]
    if (text[i] === '[' && text[i + 1] === '[') {
      const end = text.indexOf(']]', i + 2);
      if (end !== -1) {
        const inner = text.slice(i + 2, end);
        if (!inner.includes('\n')) {
          const pipeIdx = inner.indexOf('|');
          const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
          const alias = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).trim();
          if (target) {
            flushBuffer();
            tokens.push({ type: 'wikilink', target, alias: alias || target });
            i = end + 2;
            continue;
          }
        }
      }
    }

    // 3. Standard Markdown link [label](url)
    if (text[i] === '[') {
      const closeBracket = text.indexOf(']', i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const closeParen = text.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket);
          const url = text.slice(closeBracket + 2, closeParen).trim();
          if (isSafeUrl(url)) {
            flushBuffer();
            tokens.push({ type: 'link', label, url });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // 4. Bold (**text** or __text__)
    if (
      (text[i] === '*' && text[i + 1] === '*') ||
      (text[i] === '_' && text[i + 1] === '_')
    ) {
      const delim = text.slice(i, i + 2);
      const end = text.indexOf(delim, i + 2);
      if (end > i + 2) {
        flushBuffer();
        tokens.push({ type: 'bold', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // 5. Strikethrough (~~text~~)
    if (text[i] === '~' && text[i + 1] === '~') {
      const end = text.indexOf('~~', i + 2);
      if (end > i + 2) {
        flushBuffer();
        tokens.push({ type: 'strike', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // 5b. Obsidian highlight (==text==)
    if (text[i] === '=' && text[i + 1] === '=') {
      const end = text.indexOf('==', i + 2);
      if (end > i + 2) {
        flushBuffer();
        tokens.push({ type: 'highlight', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // 5c. Strictly allowlisted inline color / mark tags (<span style="color:#rrggbb"> / <mark style="background-color:#rrggbb">)
    if (text[i] === '<') {
      const spanMatch = text
        .slice(i)
        .match(/^<span\s+style="color:(#[0-9a-fA-F]{6})">([\s\S]*?)<\/span>/);
      if (spanMatch) {
        flushBuffer();
        tokens.push({
          type: 'styled',
          styleKind: 'color',
          color: spanMatch[1],
          children: parseInline(spanMatch[2]),
        });
        i += spanMatch[0].length;
        continue;
      }
      const markMatch = text
        .slice(i)
        .match(/^<mark\s+style="background-color:(#[0-9a-fA-F]{6})">([\s\S]*?)<\/mark>/);
      if (markMatch) {
        flushBuffer();
        tokens.push({
          type: 'styled',
          styleKind: 'bg',
          color: markMatch[1],
          children: parseInline(markMatch[2]),
        });
        i += markMatch[0].length;
        continue;
      }
      const underlineMatch = text.slice(i).match(/^<u>([\s\S]*?)<\/u>/i);
      if (underlineMatch) {
        flushBuffer();
        tokens.push({
          type: 'underline',
          children: parseInline(underlineMatch[1]),
        });
        i += underlineMatch[0].length;
        continue;
      }
    }

    // 6. Italic (*text* or _text_)
    if (text[i] === '*' || (text[i] === '_' && (i === 0 || /\s/.test(text[i - 1])))) {
      const delim = text[i];
      const end = text.indexOf(delim, i + 1);
      if (end > i + 1 && text[i + 1] !== ' ') {
        const inner = text.slice(i + 1, end);
        if (!inner.endsWith(' ')) {
          flushBuffer();
          tokens.push({ type: 'italic', children: parseInline(inner) });
          i = end + 1;
          continue;
        }
      }
    }

    // 7. Inline #tag
    if (text[i] === '#') {
      const prev = i === 0 ? '' : text[i - 1];
      const validBoundary = i === 0 || /[\s([,;:]/.test(prev);
      if (validBoundary) {
        const tagMatch = text.slice(i).match(/^#([a-zA-Z][a-zA-Z0-9_/-]*)/);
        if (tagMatch) {
          flushBuffer();
          tokens.push({ type: 'tag', tag: tagMatch[1].toLowerCase() });
          i += tagMatch[0].length;
          continue;
        }
      }
    }

    buffer += text[i];
    i += 1;
  }

  flushBuffer();
  return tokens;
}

function splitTableRow(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const fenceMarker = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const language = fenceMatch[2].trim();
      const startLine = i;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const closeMatch = lines[i].match(/^\s*(`{3,}|~{3,})\s*$/);
        if (
          closeMatch &&
          closeMatch[1][0] === fenceMarker &&
          closeMatch[1].length >= fenceLen
        ) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
        line: startLine,
      });
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
        text: headingMatch[2],
        line: i,
      });
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', line: i });
      i += 1;
      continue;
    }

    // Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const startLine = i;
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows, line: startLine });
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const startLine = i;
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines, line: startLine });
      continue;
    }

    // List (unordered, task, or ordered)
    const unorderedMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
    const orderedMatch = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
    if (unorderedMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const startLine = i;
      const items: ListItem[] = [];

      while (i < lines.length) {
        const current = lines[i];
        const match = ordered
          ? current.match(/^(\s*)\d+[.)]\s+(.*)$/)
          : current.match(/^(\s*)[-*+]\s+(.*)$/);
        if (!match) break;

        const indent = Math.floor(match[1].length / 2);
        const body = match[2];
        const taskMatch = !ordered ? body.match(/^\[([ xX])\]\s+(.*)$/) : null;

        if (taskMatch) {
          items.push({
            text: taskMatch[2],
            line: i,
            indent,
            task: true,
            checked: taskMatch[1].toLowerCase() === 'x',
          });
        } else {
          items.push({
            text: body,
            line: i,
            indent,
          });
        }
        i += 1;
      }

      blocks.push({ type: 'list', ordered, items, line: startLine });
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const startLine = i;
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      if (
        !next.trim() ||
        /^(#{1,6})\s+/.test(next) ||
        /^\s*(`{3,}|~{3,})/.test(next) ||
        /^\s*>/.test(next) ||
        /^\s*[-*+]\s+/.test(next) ||
        /^\s*\d+[.)]\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next.trim()) ||
        (next.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n'), line: startLine });
  }

  return blocks;
}

export function toggleTaskCheckboxLine(markdown: string, lineIndex: number): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const line = lines[lineIndex];
  const updated = line.replace(/^(\s*[-*+]\s+\[)([ xX])(\]\s+)/, (_m, p1, state, p3) => {
    return `${p1}${state.toLowerCase() === 'x' ? ' ' : 'x'}${p3}`;
  });
  lines[lineIndex] = updated;
  return lines.join('\n');
}
