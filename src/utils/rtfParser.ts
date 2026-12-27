function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface RtfState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  ignore: boolean;
  uc: number;
}

const SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'themedata',
  'colorschememapping',
  'datastore',
  'latentstyles',
  'rsidtbl',
  'generator',
  'header',
  'footer',
  'headerl',
  'headerr',
  'footerl',
  'footerr',
  'xmlnstbl',
  'listtable',
  'listoverridetable',
  'pgdsctbl',
  'mmathPr',
]);

/**
 * Parses RTF content locally into clean formatted HTML paragraphs without relying on external viewers.
 */
export function parseRtfToHtml(rtfInput: string): string {
  const input = rtfInput.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!input.trim()) return '<p>(Empty RTF document)</p>';
  if (!input.trimStart().startsWith('{\\rtf')) {
    return input
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
      .join('\n');
  }

  const stack: RtfState[] = [];
  let state: RtfState = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    ignore: false,
    uc: 1,
  };

  let paragraphs: string[] = [];
  let currentRuns: Array<{ text: string; b: boolean; i: boolean; u: boolean; s: boolean }> = [];
  let pendingText = '';
  let skipChars = 0;

  const flushText = () => {
    if (!pendingText) return;
    currentRuns.push({
      text: pendingText,
      b: state.bold,
      i: state.italic,
      u: state.underline,
      s: state.strike,
    });
    pendingText = '';
  };

  const flushParagraph = () => {
    flushText();
    if (currentRuns.length === 0) {
      paragraphs.push('<p>&nbsp;</p>');
      return;
    }
    const html = currentRuns
      .map((run) => {
        let content = escapeHtml(run.text).replace(/\n/g, '<br/>');
        if (run.b) content = `<strong>${content}</strong>`;
        if (run.i) content = `<em>${content}</em>`;
        if (run.u) content = `<u>${content}</u>`;
        if (run.s) content = `<s>${content}</s>`;
        return content;
      })
      .join('');
    paragraphs.push(`<p>${html}</p>`);
    currentRuns = [];
  };

  let idx = 0;
  const len = input.length;

  while (idx < len) {
    const ch = input[idx];

    if (ch === '{') {
      flushText();
      stack.push({ ...state });
      idx += 1;
      // Check for \* ignorable destination
      if (input[idx] === '\\' && input[idx + 1] === '*') {
        state.ignore = true;
        idx += 2;
      }
      continue;
    }

    if (ch === '}') {
      flushText();
      state = stack.pop() ?? {
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        ignore: false,
        uc: 1,
      };
      idx += 1;
      continue;
    }

    if (ch === '\n') {
      idx += 1;
      continue;
    }

    if (ch === '\\') {
      idx += 1;
      if (idx >= len) break;
      const next = input[idx];

      if (next === '\\' || next === '{' || next === '}') {
        if (!state.ignore) {
          if (skipChars > 0) skipChars -= 1;
          else pendingText += next;
        }
        idx += 1;
        continue;
      }

      if (next === "'") {
        const hex = input.slice(idx + 1, idx + 3);
        const code = parseInt(hex, 16);
        if (!state.ignore && Number.isFinite(code)) {
          if (skipChars > 0) {
            skipChars -= 1;
          } else {
            pendingText += String.fromCharCode(code);
          }
        }
        idx += 3;
        continue;
      }

      if (next === '~') {
        if (!state.ignore) pendingText += '\u00a0';
        idx += 1;
        continue;
      }

      if (next === '-' || next === '_') {
        if (!state.ignore && next === '_') pendingText += '-';
        idx += 1;
        continue;
      }

      // Control word
      const wordMatch = input.slice(idx).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (wordMatch) {
        const word = wordMatch[1];
        const param = wordMatch[2] !== undefined ? parseInt(wordMatch[2], 10) : undefined;
        idx += wordMatch[0].length;

        if (SKIP_DESTINATIONS.has(word)) {
          state.ignore = true;
          continue;
        }

        if (state.ignore) continue;

        if (word === 'par' || word === 'pard' && paragraphs.length > 0 && pendingText.length > 0) {
          if (word === 'par') {
            flushParagraph();
          } else {
            state.bold = false;
            state.italic = false;
            state.underline = false;
            state.strike = false;
          }
        } else if (word === 'line') {
          pendingText += '\n';
        } else if (word === 'tab') {
          pendingText += '    ';
        } else if (word === 'b') {
          flushText();
          state.bold = param !== 0;
        } else if (word === 'i') {
          flushText();
          state.italic = param !== 0;
        } else if (word === 'ul') {
          flushText();
          state.underline = param !== 0;
        } else if (word === 'ulnone') {
          flushText();
          state.underline = false;
        } else if (word === 'strike') {
          flushText();
          state.strike = param !== 0;
        } else if (word === 'plain') {
          flushText();
          state.bold = false;
          state.italic = false;
          state.underline = false;
          state.strike = false;
        } else if (word === 'uc' && param !== undefined) {
          state.uc = Math.max(0, param);
        } else if (word === 'u' && param !== undefined) {
          const codePoint = param < 0 ? param + 65536 : param;
          pendingText += String.fromCharCode(codePoint);
          skipChars = state.uc;
        } else if (word === 'emdash') {
          pendingText += '—';
        } else if (word === 'endash') {
          pendingText += '–';
        } else if (word === 'lquote') {
          pendingText += '‘';
        } else if (word === 'rquote') {
          pendingText += '’';
        } else if (word === 'ldblquote') {
          pendingText += '“';
        } else if (word === 'rdblquote') {
          pendingText += '”';
        } else if (word === 'bullet') {
          pendingText += '• ';
        }
        continue;
      }

      idx += 1;
      continue;
    }

    if (!state.ignore) {
      if (skipChars > 0) {
        skipChars -= 1;
      } else {
        pendingText += ch;
      }
    }
    idx += 1;
  }

  flushParagraph();

  // Trim trailing empty placeholder paragraphs
  paragraphs = paragraphs.filter((p, i) => !(p === '<p>&nbsp;</p>' && i === paragraphs.length - 1));
  if (paragraphs.length === 0) return '<p>(Empty RTF document)</p>';
  return paragraphs.join('\n');
}

/**
 * Extracts readable ASCII/UTF-8 text strings from legacy binary .doc/.ppt buffers
 * so users always see readable content inside Folio instead of a blocking placeholder card.
 */
export function extractReadableStringsFromBinary(bytes: Uint8Array, minLen = 4): string[] {
  const results: string[] = [];
  let buf = '';

  const flush = () => {
    const trimmed = buf.replace(/\s+/g, ' ').trim();
    if (trimmed.length >= minLen && /[a-zA-Z0-9]/.test(trimmed)) {
      results.push(trimmed);
    }
    buf = '';
  };

  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 10 || b === 13 || b === 9) {
      flush();
    } else if (b >= 32 && b <= 126) {
      buf += String.fromCharCode(b);
    } else {
      flush();
    }
  }
  flush();

  // Filter obvious OLE/metadata noise while preserving human prose
  const noiseRe = /^(?:Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|CompObj|Microsoft|Normal\.dot|Times New Roman|Calibri|Arial|Courier|Cambria|Wingdings|_PID_|bjbj|\d+Table|Data|1Table)$/i;
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const s of results) {
    if (noiseRe.test(s)) continue;
    if (/^[^a-zA-Z]*$/.test(s)) continue;
    if (/[{}\[\]^~|\\]{3,}/.test(s)) continue;
    if (!seen.has(s)) {
      seen.add(s);
      deduped.push(s);
    }
    if (deduped.length >= 400) break;
  }
  return deduped;
}
