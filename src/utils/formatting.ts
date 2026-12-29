export type HeadingLevel = 0 | 1 | 2 | 3 | 4;

export interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  highlight: boolean;
  inlineCode: boolean;
  codeBlock: boolean;
  blockquote: boolean;
  bulletList: boolean;
  orderedList: boolean;
  taskList: boolean;
  link: boolean;
  headingLevel: HeadingLevel;
  hasTextColor: boolean;
  hasBgColor: boolean;
}

export interface TextEditResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

export interface ColorSwatch {
  name: string;
  value: string;
}

export const CURATED_TEXT_COLORS: ColorSwatch[] = [
  { name: 'Rose', value: '#f43f5e' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Emerald', value: '#10b981' },
  { name: 'Sky', value: '#38bdf8' },
  { name: 'Violet', value: '#8b5cf6' },
  { name: 'Coral', value: '#fb7185' },
  { name: 'Teal', value: '#2dd4bf' },
  { name: 'Slate', value: '#94a3b8' },
];

export const CURATED_HIGHLIGHT_COLORS: ColorSwatch[] = [
  { name: 'Sunbeam', value: '#fde047' },
  { name: 'Peach', value: '#fdba74' },
  { name: 'Mint', value: '#86efac' },
  { name: 'Ice', value: '#7dd3fc' },
  { name: 'Lavender', value: '#c4b5fd' },
  { name: 'Blush', value: '#f9a8d4' },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

function getLineBounds(content: string, pos: number): { start: number; end: number } {
  const safePos = Math.max(0, Math.min(pos, content.length));
  const start = content.lastIndexOf('\n', safePos - 1) + 1;
  const nextNl = content.indexOf('\n', safePos);
  const end = nextNl === -1 ? content.length : nextNl;
  return { start, end };
}

function isCursorInsidePair(
  content: string,
  start: number,
  end: number,
  open: string,
  close: string
): boolean {
  const line = getLineBounds(content, start);
  const before = content.slice(line.start, start);
  const after = content.slice(end, line.end);

  // Immediately surrounded selection
  if (before.endsWith(open) && after.startsWith(close)) {
    return true;
  }

  // Selection itself includes the delimiters
  const sel = content.slice(start, end);
  if (sel.length >= open.length + close.length && sel.startsWith(open) && sel.endsWith(close)) {
    return true;
  }

  // Cursor sits strictly inside a pair on the current line
  if (open === close) {
    const escaped = open.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // For single `*`, avoid matching `**` bold delimiters
    const regex =
      open === '*'
        ? /(?<!\*)\*(?!\*)([^*\n]+?)(?<!\*)\*(?!\*)/g
        : new RegExp(`${escaped}([^\\n]+?)${escaped}`, 'g');
    const lineText = content.slice(line.start, line.end);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(lineText)) !== null) {
      const mStart = line.start + m.index;
      const mEnd = mStart + m[0].length;
      if (start >= mStart && end <= mEnd) {
        return true;
      }
    }
  }

  return false;
}

function isInsideFencedCodeBlock(content: string, pos: number): boolean {
  const before = content.slice(0, pos);
  const lines = before.split('\n');
  let inFence = false;
  let fenceChar = '';
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^\s*(`{3,}|~{3,})/);
    if (match) {
      const ch = match[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
    }
  }
  return inFence;
}

export function detectActiveFormats(
  content: string,
  selectionStart: number,
  selectionEnd: number
): ActiveFormats {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const lineBounds = getLineBounds(content, start);
  const lineText = content.slice(lineBounds.start, lineBounds.end);

  const headingMatch = lineText.match(/^(#{1,4})\s/);
  const headingLevel = (headingMatch ? headingMatch[1].length : 0) as HeadingLevel;

  const taskList = /^\s*[-*+]\s+\[[ xX]\]\s/.test(lineText);
  const bulletList = !taskList && /^\s*[-*+]\s/.test(lineText);
  const orderedList = /^\s*\d+[.)]\s/.test(lineText);
  const blockquote = /^\s*>\s?/.test(lineText);

  const sel = content.slice(start, end);
  const beforeLine = content.slice(lineBounds.start, start);
  const afterLine = content.slice(end, lineBounds.end);

  const hasTextColor =
    /<span\s+style="color:#[0-9a-fA-F]{6}">/.test(beforeLine) && /<\/span>/.test(afterLine)
      ? true
      : /^<span\s+style="color:#[0-9a-fA-F]{6}">.*<\/span>$/.test(sel);

  const hasBgColor =
    /<mark\s+style="background-color:#[0-9a-fA-F]{6}">/.test(beforeLine) &&
    /<\/mark>/.test(afterLine)
      ? true
      : /^<mark\s+style="background-color:#[0-9a-fA-F]{6}">.*<\/mark>$/.test(sel);

  const link =
    /\[[^\]]*$/.test(beforeLine) && /^[^\]]*\]\([^)]*\)/.test(afterLine)
      ? true
      : /^\[[^\]]+\]\([^)]+\)$/.test(sel);

  return {
    bold: isCursorInsidePair(content, start, end, '**', '**'),
    italic: isCursorInsidePair(content, start, end, '*', '*'),
    underline:
      (beforeLine.includes('<u>') && afterLine.includes('</u>')) ||
      /^<u>[\s\S]*<\/u>$/i.test(sel),
    strikethrough: isCursorInsidePair(content, start, end, '~~', '~~'),
    highlight: isCursorInsidePair(content, start, end, '==', '=='),
    inlineCode: isCursorInsidePair(content, start, end, '`', '`'),
    codeBlock: isInsideFencedCodeBlock(content, start),
    blockquote,
    bulletList,
    orderedList,
    taskList,
    link,
    headingLevel,
    hasTextColor,
    hasBgColor,
  };
}

/**
 * Wrap or unwrap HTML <u>...</u> underline tags for Markdown notes.
 */
export function toggleUnderlineFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  fallbackText = 'underlined text'
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const openTag = '<u>';
  const closeTag = '</u>';

  if (
    start >= openTag.length &&
    content.slice(start - openTag.length, start).toLowerCase() === openTag &&
    content.slice(end, end + closeTag.length).toLowerCase() === closeTag
  ) {
    const updated =
      content.slice(0, start - openTag.length) +
      content.slice(start, end) +
      content.slice(end + closeTag.length);
    return {
      content: updated,
      selectionStart: start - openTag.length,
      selectionEnd: end - openTag.length,
    };
  }

  const selected = content.slice(start, end);
  const match = selected.match(/^<u>([\s\S]*)<\/u>$/i);
  if (match) {
    const inner = match[1];
    const updated = content.slice(0, start) + inner + content.slice(end);
    return {
      content: updated,
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  const inner = selected || fallbackText;
  const updated = content.slice(0, start) + openTag + inner + closeTag + content.slice(end);
  return {
    content: updated,
    selectionStart: start + openTag.length,
    selectionEnd: start + openTag.length + inner.length,
  };
}

/**
 * Wrap or unwrap an inline Markdown marker (e.g. `**`, `*`, `~~`, `==`, `` ` ``).
 */
export function toggleInlineFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  marker: string,
  fallbackText: string
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const len = marker.length;

  // Case 1: markers sit directly outside the selection
  if (
    start >= len &&
    content.slice(start - len, start) === marker &&
    content.slice(end, end + len) === marker
  ) {
    const updated = content.slice(0, start - len) + content.slice(start, end) + content.slice(end + len);
    return {
      content: updated,
      selectionStart: start - len,
      selectionEnd: end - len,
    };
  }

  // Case 2: selection includes the markers
  const selected = content.slice(start, end);
  if (selected.length >= len * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(len, selected.length - len);
    const updated = content.slice(0, start) + inner + content.slice(end);
    return {
      content: updated,
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  // Wrap selection (or insert fallback)
  const inner = selected || fallbackText;
  const updated = content.slice(0, start) + marker + inner + marker + content.slice(end);
  return {
    content: updated,
    selectionStart: start + len,
    selectionEnd: start + len + inner.length,
  };
}

export function setLineHeading(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  level: HeadingLevel
): TextEditResult {
  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lastNl = content.indexOf('\n', selectionEnd);
  const lineEnd = lastNl === -1 ? content.length : lastNl;

  const block = content.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  const updatedLines = lines.map((line) => {
    const stripped = line.replace(/^#{1,6}\s+/, '');
    if (level === 0) return stripped;
    return `${'#'.repeat(level)} ${stripped}`;
  });

  const replacement = updatedLines.join('\n');
  const updated = content.slice(0, lineStart) + replacement + content.slice(lineEnd);
  const delta = replacement.length - block.length;
  return {
    content: updated,
    selectionStart: Math.max(lineStart, selectionStart + (lines.length === 1 ? delta : 0)),
    selectionEnd: Math.max(lineStart, selectionEnd + delta),
  };
}

export type ListPrefixKind = 'bullet' | 'ordered' | 'task' | 'quote';

export function toggleLinePrefix(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  kind: ListPrefixKind
): TextEditResult {
  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lastNl = content.indexOf('\n', selectionEnd);
  const lineEnd = lastNl === -1 ? content.length : lastNl;

  const block = content.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  const isAlreadyKind = (line: string): boolean => {
    switch (kind) {
      case 'task':
        return /^\s*[-*+]\s+\[[ xX]\]\s/.test(line);
      case 'bullet':
        return !/^\s*[-*+]\s+\[[ xX]\]\s/.test(line) && /^\s*[-*+]\s/.test(line);
      case 'ordered':
        return /^\s*\d+[.)]\s/.test(line);
      case 'quote':
        return /^\s*>\s?/.test(line);
    }
  };

  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
  const shouldRemove = nonEmptyLines.length > 0 && nonEmptyLines.every(isAlreadyKind);

  const stripPrefix = (line: string): string => {
    if (kind === 'quote') return line.replace(/^\s*>\s?/, '');
    return line
      .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/^\s*\d+[.)]\s+/, '');
  };

  let orderIdx = 1;
  const updatedLines = lines.map((line) => {
    if (shouldRemove) return stripPrefix(line);
    if (kind === 'quote') return `> ${line.replace(/^\s*>\s?/, '')}`;
    const base = stripPrefix(line);
    if (kind === 'bullet') return `- ${base}`;
    if (kind === 'task') return `- [ ] ${base}`;
    return `${orderIdx++}. ${base}`;
  });

  const replacement = updatedLines.join('\n');
  const updated = content.slice(0, lineStart) + replacement + content.slice(lineEnd);
  const delta = replacement.length - block.length;
  return {
    content: updated,
    selectionStart: lines.length === 1 ? Math.max(lineStart, selectionStart + delta) : lineStart,
    selectionEnd: Math.max(lineStart, selectionEnd + delta),
  };
}

export function applyInlineColor(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  kind: 'text' | 'highlight',
  hexColor: string | null
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const selected = content.slice(start, end);

  const tagName = kind === 'text' ? 'span' : 'mark';
  const styleProp = kind === 'text' ? 'color' : 'background-color';
  const stripRe =
    kind === 'text'
      ? /^<span\s+style="color:#[0-9a-fA-F]{6}">([\s\S]*)<\/span>$/
      : /^<mark\s+style="background-color:#[0-9a-fA-F]{6}">([\s\S]*)<\/mark>$/;

  const unwrappedInner = selected.match(stripRe)?.[1] ?? selected;

  if (!hexColor) {
    // Remove tag from selection or from surrounding tags
    const beforeRe =
      kind === 'text'
        ? /<span\s+style="color:#[0-9a-fA-F]{6}">$/
        : /<mark\s+style="background-color:#[0-9a-fA-F]{6}">$/;
    const afterRe = kind === 'text' ? /^<\/span>/ : /^<\/mark>/;
    const before = content.slice(0, start);
    const after = content.slice(end);
    const beforeMatch = before.match(beforeRe);
    const afterMatch = after.match(afterRe);

    if (selected !== unwrappedInner) {
      const updated = before + unwrappedInner + after;
      return { content: updated, selectionStart: start, selectionEnd: start + unwrappedInner.length };
    }
    if (beforeMatch && afterMatch) {
      const newBefore = before.slice(0, before.length - beforeMatch[0].length);
      const newAfter = after.slice(afterMatch[0].length);
      const updated = newBefore + selected + newAfter;
      return {
        content: updated,
        selectionStart: newBefore.length,
        selectionEnd: newBefore.length + selected.length,
      };
    }
    return { content, selectionStart: start, selectionEnd: end };
  }

  if (!isValidHexColor(hexColor)) {
    return { content, selectionStart: start, selectionEnd: end };
  }

  const inner = unwrappedInner || (kind === 'text' ? 'colored text' : 'highlighted text');
  const openTag = `<${tagName} style="${styleProp}:${hexColor.toLowerCase()}">`;
  const closeTag = `</${tagName}>`;
  const updated = content.slice(0, start) + openTag + inner + closeTag + content.slice(end);
  return {
    content: updated,
    selectionStart: start + openTag.length,
    selectionEnd: start + openTag.length + inner.length,
  };
}

export function insertCodeBlock(
  content: string,
  selectionStart: number,
  selectionEnd: number
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const selected = content.slice(start, end) || 'code here';
  const needLeadingNl = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
  const needTrailingNl = end < content.length && content[end] !== '\n' ? '\n' : '';
  const prefix = `${needLeadingNl}\`\`\`\n`;
  const suffix = `\n\`\`\`${needTrailingNl}`;
  const updated = content.slice(0, start) + prefix + selected + suffix + content.slice(end);
  return {
    content: updated,
    selectionStart: start + prefix.length,
    selectionEnd: start + prefix.length + selected.length,
  };
}

export function insertHorizontalRule(
  content: string,
  selectionStart: number,
  selectionEnd: number
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const needLeading = start > 0 && content[start - 1] !== '\n' ? '\n\n' : start > 0 ? '\n' : '';
  const snippet = `${needLeading}---\n\n`;
  const updated = content.slice(0, start) + snippet + content.slice(end);
  const cursor = start + snippet.length;
  return { content: updated, selectionStart: cursor, selectionEnd: cursor };
}

export function normalizeUrlIfValid(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return trimmed;
  if (/^www\.[^\s]+\.[^\s]+$/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export function insertMarkdownLink(
  content: string,
  selectionStart: number,
  selectionEnd: number
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const selected = content.slice(start, end);
  const trimmed = selected.trim();
  const normalizedUrl = normalizeUrlIfValid(trimmed);

  if (normalizedUrl) {
    const snippet = `[${trimmed}](${normalizedUrl})`;
    const updated = content.slice(0, start) + snippet + content.slice(end);
    const cursor = start + snippet.length;
    return { content: updated, selectionStart: cursor, selectionEnd: cursor };
  }

  const label = selected || 'link text';
  const url = 'https://example.com';
  const snippet = `[${label}](${url})`;
  const updated = content.slice(0, start) + snippet + content.slice(end);
  const urlStart = start + label.length + 3;
  return { content: updated, selectionStart: urlStart, selectionEnd: urlStart + url.length };
}

export function insertMarkdownTable(
  content: string,
  selectionStart: number,
  selectionEnd: number
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const needLeading = start > 0 && content[start - 1] !== '\n' ? '\n\n' : start > 0 ? '\n' : '';
  const needTrailing = end < content.length && content[end] !== '\n' ? '\n\n' : '\n';
  const header = '| Column 1 | Column 2 | Column 3 |';
  const table = `${needLeading}${header}\n| --- | --- | --- |\n| Cell 1 | Cell 2 | Cell 3 |${needTrailing}`;
  const updated = content.slice(0, start) + table + content.slice(end);
  const firstHeaderStart = start + needLeading.length + 2;
  return {
    content: updated,
    selectionStart: firstHeaderStart,
    selectionEnd: firstHeaderStart + 'Column 1'.length,
  };
}

export function indentMarkdownLines(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  indentUnit = '  '
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const selected = content.slice(start, end);

  // Single caret (no selection): indent list line from start, otherwise insert spaces at caret
  if (start === end) {
    const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndIdx = content.indexOf('\n', start);
    const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
    const currentLine = content.slice(lineStart, lineEnd);
    const isListLine = /^\s*(?:[-*+]|\d+[.)]|>)\s/.test(currentLine);
    if (isListLine) {
      const updated = content.slice(0, lineStart) + indentUnit + content.slice(lineStart);
      return {
        content: updated,
        selectionStart: start + indentUnit.length,
        selectionEnd: start + indentUnit.length,
      };
    }
    const updated = content.slice(0, start) + indentUnit + content.slice(end);
    return {
      content: updated,
      selectionStart: start + indentUnit.length,
      selectionEnd: start + indentUnit.length,
    };
  }

  // Multi-line selection: indent every covered line
  if (selected.includes('\n')) {
    const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndIdx = content.indexOf('\n', end > start && content[end - 1] === '\n' ? end - 1 : end);
    const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
    const block = content.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const replacement = lines.map((line) => `${indentUnit}${line}`).join('\n');
    const updated = content.slice(0, lineStart) + replacement + content.slice(lineEnd);
    return {
      content: updated,
      selectionStart: start + indentUnit.length,
      selectionEnd: end + indentUnit.length * lines.length,
    };
  }

  // Single-line selection: insert spaces at selection start replacing selection
  const updated = content.slice(0, start) + indentUnit + content.slice(end);
  return {
    content: updated,
    selectionStart: start + indentUnit.length,
    selectionEnd: start + indentUnit.length,
  };
}

export function outdentMarkdownLines(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  indentUnit = '  '
): TextEditResult {
  const start = Math.max(0, Math.min(selectionStart, content.length));
  const end = Math.max(start, Math.min(selectionEnd, content.length));
  const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = content.indexOf('\n', end > start && content[end - 1] === '\n' ? end - 1 : end);
  const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;

  const block = content.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  let removedFirst = 0;
  let removedTotal = 0;

  const outdented = lines.map((line, idx) => {
    let removeCount = 0;
    if (line.startsWith(indentUnit)) {
      removeCount = indentUnit.length;
    } else if (line.startsWith('\t')) {
      removeCount = 1;
    } else {
      const leadSpaces = line.match(/^ +/)?.[0].length ?? 0;
      removeCount = Math.min(leadSpaces, indentUnit.length);
    }
    if (idx === 0) removedFirst = removeCount;
    removedTotal += removeCount;
    return line.slice(removeCount);
  });

  if (removedTotal === 0) {
    return { content, selectionStart: start, selectionEnd: end };
  }

  const replacement = outdented.join('\n');
  const updated = content.slice(0, lineStart) + replacement + content.slice(lineEnd);
  const nextStart = Math.max(lineStart, start - removedFirst);
  const nextEnd = Math.max(nextStart, end - removedTotal);
  return { content: updated, selectionStart: nextStart, selectionEnd: nextEnd };
}

