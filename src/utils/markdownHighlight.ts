import { findSpellingIssues } from './spellcheck';

export interface SyntaxColorSet {
  headings: string;
  emphasis: string;
  links: string;
  tags: string;
  listsCode: string;
  underline: string;
  strikethrough: string;
  highlight: string;
}

export type SyntaxPaletteId =
  | 'monochrome-subtle'
  | 'obsidian-classic'
  | 'nord'
  | 'warm-amber'
  | 'high-contrast'
  | 'custom';

export interface SyntaxPalettePreset {
  id: Exclude<SyntaxPaletteId, 'custom'>;
  name: string;
  description: string;
  dark: SyntaxColorSet;
  light: SyntaxColorSet;
}

export const SYNTAX_PALETTE_PRESETS: SyntaxPalettePreset[] = [
  {
    id: 'monochrome-subtle',
    name: 'Monochrome Subtle',
    description: 'Refined grayscale with crisp cyan link accents',
    dark: {
      headings: '#fafafa',
      emphasis: '#d4d4d8',
      links: '#67e8f9',
      tags: '#a1a1aa',
      listsCode: '#b4b4bc',
      underline: '#7dd3fc',
      strikethrough: '#f87171',
      highlight: '#facc15',
    },
    light: {
      headings: '#09090b',
      emphasis: '#3f3f46',
      links: '#0284c7',
      tags: '#52525b',
      listsCode: '#475569',
      underline: '#0369a1',
      strikethrough: '#dc2626',
      highlight: '#ca8a04',
    },
  },
  {
    id: 'obsidian-classic',
    name: 'Obsidian Classic',
    description: 'Violet links, soft indigo headings, warm markers',
    dark: {
      headings: '#e4d9ff',
      emphasis: '#f5c2e7',
      links: '#a78bfa',
      tags: '#7dd3fc',
      listsCode: '#94a3b8',
      underline: '#67e8f9',
      strikethrough: '#f38ba8',
      highlight: '#f9e2af',
    },
    light: {
      headings: '#4c1d95',
      emphasis: '#be185d',
      links: '#7c3aed',
      tags: '#0369a1',
      listsCode: '#475569',
      underline: '#0284c7',
      strikethrough: '#be123c',
      highlight: '#b45309',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    description: 'Cool arctic blues, frost cyan, muted slate',
    dark: {
      headings: '#88c0d0',
      emphasis: '#ebcb8b',
      links: '#81a1c1',
      tags: '#a3be8c',
      listsCode: '#b48ead',
      underline: '#8fbcbb',
      strikethrough: '#bf616a',
      highlight: '#ebcb8b',
    },
    light: {
      headings: '#2e5c6e',
      emphasis: '#9a6b16',
      links: '#3b6288',
      tags: '#4a6b35',
      listsCode: '#6c4968',
      underline: '#2a7b78',
      strikethrough: '#a63e47',
      highlight: '#a16207',
    },
  },
  {
    id: 'warm-amber',
    name: 'Warm Amber',
    description: 'Golden amber headings with terracotta and sage',
    dark: {
      headings: '#fbbf24',
      emphasis: '#fb923c',
      links: '#60a5fa',
      tags: '#86efac',
      listsCode: '#d6d3d1',
      underline: '#38bdf8',
      strikethrough: '#f87171',
      highlight: '#fde047',
    },
    light: {
      headings: '#b45309',
      emphasis: '#c2410c',
      links: '#2563eb',
      tags: '#15803d',
      listsCode: '#57534e',
      underline: '#0284c7',
      strikethrough: '#dc2626',
      highlight: '#ca8a04',
    },
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    description: 'Bold vivid differentiation for fast scanning',
    dark: {
      headings: '#ffffff',
      emphasis: '#fde047',
      links: '#38bdf8',
      tags: '#4ade80',
      listsCode: '#f472b6',
      underline: '#22d3ee',
      strikethrough: '#fb7185',
      highlight: '#facc15',
    },
    light: {
      headings: '#000000',
      emphasis: '#b45309',
      links: '#0369a1',
      tags: '#15803d',
      listsCode: '#be185d',
      underline: '#0e7490',
      strikethrough: '#be123c',
      highlight: '#a16207',
    },
  },
];

export const DEFAULT_SYNTAX_PALETTE_ID: SyntaxPaletteId = 'monochrome-subtle';

export function getPresetSyntaxColors(
  paletteId: SyntaxPaletteId,
  isDark: boolean
): SyntaxColorSet {
  const preset =
    SYNTAX_PALETTE_PRESETS.find((p) => p.id === paletteId) ?? SYNTAX_PALETTE_PRESETS[0];
  return isDark ? { ...preset.dark } : { ...preset.light };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface RangeMark {
  start: number;
  end: number;
  className: string;
}

/**
 * Computes syntax overlay spans strictly preserving original string length,
 * whitespace, and glyph advance widths so textarea caret alignment stays pixel-accurate.
 */
function collectLineSyntaxMarks(line: string, lineOffset: number, out: RangeMark[]): void {
  // Heading: # Heading ...
  const headingMatch = line.match(/^(#{1,6})(\s+)(.*)$/);
  if (headingMatch) {
    const markerLen = headingMatch[1].length;
    const spaceLen = headingMatch[2].length;
    out.push({ start: lineOffset, end: lineOffset + markerLen, className: 'md-syn-h-marker' });
    if (headingMatch[3].length > 0) {
      out.push({
        start: lineOffset + markerLen + spaceLen,
        end: lineOffset + line.length,
        className: 'md-syn-h-text',
      });
    }
    // Still highlight inline tokens inside headings
    collectInlineSyntaxMarks(headingMatch[3], lineOffset + markerLen + spaceLen, out);
    return;
  }

  // Blockquote marker: >
  const quoteMatch = line.match(/^(\s*>\s?)(.*)$/);
  if (quoteMatch) {
    out.push({
      start: lineOffset,
      end: lineOffset + quoteMatch[1].length,
      className: 'md-syn-list',
    });
    if (quoteMatch[2].length > 0) {
      out.push({
        start: lineOffset + quoteMatch[1].length,
        end: lineOffset + line.length,
        className: 'md-syn-quote',
      });
      collectInlineSyntaxMarks(quoteMatch[2], lineOffset + quoteMatch[1].length, out);
    }
    return;
  }

  // Unordered / Ordered / Checklist marker: -, *, +, 1.
  const listMatch = line.match(/^(\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)(.*)$/);
  if (listMatch) {
    out.push({
      start: lineOffset,
      end: lineOffset + listMatch[1].length,
      className: 'md-syn-list',
    });
    collectInlineSyntaxMarks(listMatch[2], lineOffset + listMatch[1].length, out);
    return;
  }

  // Horizontal rule
  if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
    out.push({ start: lineOffset, end: lineOffset + line.length, className: 'md-syn-h-marker' });
    return;
  }

  collectInlineSyntaxMarks(line, lineOffset, out);
}

function collectInlineSyntaxMarks(segment: string, baseOffset: number, out: RangeMark[]): void {
  // Inline code: `code` (prevent inner tokens from triggering inside code)
  const codeRanges: Array<[number, number]> = [];
  const codeRe = /`([^`\n]+)`/g;
  let m: RegExpExecArray | null;
  while ((m = codeRe.exec(segment)) !== null) {
    const start = baseOffset + m.index;
    const end = start + m[0].length;
    codeRanges.push([m.index, m.index + m[0].length]);
    out.push({ start, end, className: 'md-syn-code' });
  }

  const inCode = (idx: number, len: number) =>
    codeRanges.some(([cs, ce]) => idx < ce && idx + len > cs);

  // Wiki-links: [[Target]] or [[Target|Alias]]
  const wikiRe = /\[\[[^\]\n]+\]\]/g;
  while ((m = wikiRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    out.push({
      start: baseOffset + m.index,
      end: baseOffset + m.index + m[0].length,
      className: 'md-syn-link',
    });
  }

  // Markdown links & images: [text](url)
  const mdLinkRanges: Array<[number, number]> = [];
  const mdLinkRe = /(!?\[[^\]\n]*\]\([^)\n]+\))/g;
  while ((m = mdLinkRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    mdLinkRanges.push([m.index, m.index + m[0].length]);
    out.push({
      start: baseOffset + m.index,
      end: baseOffset + m.index + m[0].length,
      className: 'md-syn-link',
    });
  }

  // Bare URLs: https://...
  const urlRe = /https?:\/\/[^\s)>"']+/g;
  while ((m = urlRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    if (mdLinkRanges.some(([ls, le]) => m!.index >= ls && m!.index + m![0].length <= le)) continue;
    out.push({
      start: baseOffset + m.index,
      end: baseOffset + m.index + m[0].length,
      className: 'md-syn-link',
    });
  }

  // Bold: **text** or __text__
  const boldRe = /(\*\*|__)(?=\S)([^*\n_]+?\S|\S)\1/g;
  while ((m = boldRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    const s = baseOffset + m.index;
    const e = s + m[0].length;
    const ml = m[1].length;
    out.push({ start: s, end: s + ml, className: 'md-syn-em-marker' });
    out.push({ start: s + ml, end: e - ml, className: 'md-syn-bold' });
    out.push({ start: e - ml, end: e, className: 'md-syn-em-marker' });
  }

  // Italic: *text* (not preceded/followed by *)
  const italicRe = /(?<!\*)\*(?=\S)([^*\n]+?)\*(?!\*)/g;
  while ((m = italicRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    const s = baseOffset + m.index;
    const e = s + m[0].length;
    out.push({ start: s, end: s + 1, className: 'md-syn-em-marker' });
    out.push({ start: s + 1, end: e - 1, className: 'md-syn-italic' });
    out.push({ start: e - 1, end: e, className: 'md-syn-em-marker' });
  }

  // Strikethrough: ~~text~~
  const strikeRe = /(~~)(?=\S)([^~\n]+?)\1/g;
  while ((m = strikeRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    const s = baseOffset + m.index;
    const e = s + m[0].length;
    out.push({ start: s, end: s + 2, className: 'md-syn-strike-marker' });
    out.push({ start: s + 2, end: e - 2, className: 'md-syn-strike' });
    out.push({ start: e - 2, end: e, className: 'md-syn-strike-marker' });
  }

  // Underline HTML tags: <u>text</u>
  const uTagRe = /(<u>)([\s\S]*?)(<\/u>)/gi;
  while ((m = uTagRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    const s = baseOffset + m.index;
    const openLen = m[1].length;
    const innerLen = m[2].length;
    const closeLen = m[3].length;
    out.push({ start: s, end: s + openLen, className: 'md-syn-u-marker' });
    if (innerLen > 0) {
      out.push({
        start: s + openLen,
        end: s + openLen + innerLen,
        className: 'md-syn-underline',
      });
    }
    out.push({
      start: s + openLen + innerLen,
      end: s + openLen + innerLen + closeLen,
      className: 'md-syn-u-marker',
    });
  }

  // Underline Markdown shorthand: ++text++
  const plusUnderlineRe = /(\+\+)(?=\S)([^+\n]+?)\1/g;
  while ((m = plusUnderlineRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    const s = baseOffset + m.index;
    const e = s + m[0].length;
    out.push({ start: s, end: s + 2, className: 'md-syn-u-marker' });
    out.push({ start: s + 2, end: e - 2, className: 'md-syn-underline' });
    out.push({ start: e - 2, end: e, className: 'md-syn-u-marker' });
  }

  // Highlight: ==text==
  const highlightRe = /(==)(?=\S)([^=\n]+?)\1/g;
  while ((m = highlightRe.exec(segment)) !== null) {
    if (inCode(m.index, m[0].length)) continue;
    const s = baseOffset + m.index;
    const e = s + m[0].length;
    out.push({ start: s, end: s + 2, className: 'md-syn-hl-marker' });
    out.push({ start: s + 2, end: e - 2, className: 'md-syn-highlight' });
    out.push({ start: e - 2, end: e, className: 'md-syn-hl-marker' });
  }

  // Tags: #tag (preceded by start or whitespace, not heading marker)
  const tagRe = /(^|\s)(#[a-zA-Z][\w/-]*)/g;
  while ((m = tagRe.exec(segment)) !== null) {
    const tagOffset = m.index + m[1].length;
    const tagLen = m[2].length;
    if (inCode(tagOffset, tagLen)) continue;
    out.push({
      start: baseOffset + tagOffset,
      end: baseOffset + tagOffset + tagLen,
      className: 'md-syn-tag',
    });
  }
}

/**
 * Generates HTML for the Write editor backdrop combining optional Markdown syntax
 * highlighting and red wavy spellcheck underlines while keeping exact character indices.
 */
export function buildHighlightedMarkdownHtml(
  text: string,
  options: {
    syntaxEnabled: boolean;
    customDictionary: Set<string>;
    showSpellcheck?: boolean;
  }
): string {
  const { syntaxEnabled, customDictionary, showSpellcheck = true } = options;
  if (!text) return '';

  const marks: RangeMark[] = [];

  if (syntaxEnabled) {
    let offset = 0;
    let inFence = false;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        marks.push({ start: offset, end: offset + line.length, className: 'md-syn-list' });
        inFence = !inFence;
      } else if (inFence) {
        marks.push({ start: offset, end: offset + line.length, className: 'md-syn-code-line' });
      } else {
        collectLineSyntaxMarks(line, offset, marks);
      }
      offset += line.length + 1; // include '\n'
    }
  }

  if (showSpellcheck) {
    const spellMatches = findSpellingIssues(text, Array.from(customDictionary));
    for (const sm of spellMatches) {
      marks.push({
        start: sm.start,
        end: sm.end,
        className: syntaxEnabled ? 'spell-error-wave-syn' : 'spell-error-wave',
      });
    }
  }

  if (marks.length === 0) {
    return `${escapeHtml(text)}\n`;
  }

  // Sweep-line segmentation so overlapping marks (e.g., heading + bold + spellcheck) nest cleanly
  const boundariesSet = new Set<number>([0, text.length]);
  for (const mk of marks) {
    const s = Math.max(0, Math.min(text.length, mk.start));
    const e = Math.max(s, Math.min(text.length, mk.end));
    if (e > s) {
      boundariesSet.add(s);
      boundariesSet.add(e);
    }
  }

  const boundaries = Array.from(boundariesSet).sort((a, b) => a - b);
  let out = '';

  for (let i = 0; i < boundaries.length - 1; i++) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    if (segEnd <= segStart) continue;

    const classes: string[] = [];
    for (const mk of marks) {
      if (mk.start <= segStart && mk.end >= segEnd) {
        if (!classes.includes(mk.className)) classes.push(mk.className);
      }
    }

    const raw = escapeHtml(text.slice(segStart, segEnd));
    if (classes.length > 0) {
      out += `<span class="${classes.join(' ')}">${raw}</span>`;
    } else {
      out += raw;
    }
  }

  return `${out}\n`;
}
