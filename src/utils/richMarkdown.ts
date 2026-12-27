import {
  isSafeUrl,
  parseInline,
  parseMarkdownBlocks,
  type InlineToken,
  type ListItem,
} from './markdown';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function unescapeHtml(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase();
}

function inlineTokensToHtml(
  tokens: InlineToken[],
  existingTitles?: Set<string>
): string {
  return tokens
    .map((token) => {
      switch (token.type) {
        case 'text':
          return escapeHtml(token.value);
        case 'bold':
          return `<strong>${inlineTokensToHtml(token.children, existingTitles)}</strong>`;
        case 'italic':
          return `<em>${inlineTokensToHtml(token.children, existingTitles)}</em>`;
        case 'strike':
          return `<del>${inlineTokensToHtml(token.children, existingTitles)}</del>`;
        case 'underline':
          return `<u>${inlineTokensToHtml(token.children, existingTitles)}</u>`;
        case 'highlight':
          return `<mark data-md-highlight="true">${inlineTokensToHtml(token.children, existingTitles)}</mark>`;
        case 'styled': {
          const safeColor = HEX_COLOR_RE.test(token.color) ? token.color.toLowerCase() : null;
          const inner = inlineTokensToHtml(token.children, existingTitles);
          if (!safeColor) return inner;
          if (token.styleKind === 'color') {
            return `<span data-md-color="${safeColor}" style="color:${safeColor}">${inner}</span>`;
          }
          return `<mark data-md-bg="${safeColor}" style="background-color:${safeColor}">${inner}</mark>`;
        }
        case 'code':
          return `<code>${escapeHtml(token.value)}</code>`;
        case 'wikilink': {
          const exists = existingTitles
            ? existingTitles.has(normalizeTitleKey(token.target))
            : false;
          const aliasAttr = token.alias !== token.target ? ` data-alias="${escapeHtml(token.alias)}"` : '';
          return `<span data-wikilink="${escapeHtml(token.target)}"${aliasAttr} data-exists="${exists ? 'true' : 'false'}" class="rich-wikilink">${escapeHtml(token.alias)}</span>`;
        }
        case 'tag':
          return `<span data-tag="${escapeHtml(token.tag)}" class="rich-tag">#${escapeHtml(token.tag)}</span>`;
        case 'link': {
          if (!isSafeUrl(token.url)) return escapeHtml(token.label);
          return `<a href="${escapeHtml(token.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(token.label)}</a>`;
        }
      }
    })
    .join('');
}

function renderListItemsHtml(
  items: ListItem[],
  ordered: boolean,
  existingTitles?: Set<string>
): string {
  const isTaskList = !ordered && items.some((it) => it.task);
  const tag = ordered ? 'ol' : 'ul';
  const listAttr = isTaskList ? ' data-task-list="true"' : '';
  const body = items
    .map((item) => {
      const inner = inlineTokensToHtml(parseInline(item.text), existingTitles);
      if (item.task) {
        const checked = Boolean(item.checked);
        return `<li data-task="true" data-checked="${checked ? 'true' : 'false'}"><input type="checkbox" contenteditable="false"${checked ? ' checked="checked"' : ''} /><span class="rich-task-text">${inner || '<br>'}</span></li>`;
      }
      return `<li>${inner || '<br>'}</li>`;
    })
    .join('');
  return `<${tag}${listAttr}>${body}</${tag}>`;
}

/**
 * Convert Folio Markdown into clean, editable WYSIWYG HTML with zero raw
 * Markdown syntax markers (`#`, `**`, `*`, `-`, backticks) visible.
 */
export function markdownToRichHtml(
  markdown: string,
  existingTitles?: Set<string>
): string {
  if (!markdown || !markdown.trim()) {
    return '';
  }

  const blocks = parseMarkdownBlocks(markdown);
  const parts = blocks.map((block) => {
    switch (block.type) {
      case 'heading': {
        const lvl = Math.min(6, Math.max(1, block.level));
        return `<h${lvl}>${inlineTokensToHtml(parseInline(block.text), existingTitles)}</h${lvl}>`;
      }
      case 'paragraph': {
        const lines = block.text.split('\n');
        const html = lines
          .map((line) => inlineTokensToHtml(parseInline(line), existingTitles))
          .join('<br>');
        return `<p>${html}</p>`;
      }
      case 'code': {
        const langAttr = block.language
          ? ` data-code-lang="${escapeHtml(block.language)}"`
          : '';
        return `<pre${langAttr}><code>${escapeHtml(block.code)}</code></pre>`;
      }
      case 'blockquote': {
        const inner = block.lines
          .map((line) => `<p>${inlineTokensToHtml(parseInline(line), existingTitles) || '<br>'}</p>`)
          .join('');
        return `<blockquote>${inner}</blockquote>`;
      }
      case 'hr':
        return '<hr />';
      case 'list':
        return renderListItemsHtml(block.items, block.ordered, existingTitles);
      case 'table': {
        const thead = `<thead><tr>${block.headers
          .map((h) => `<th>${inlineTokensToHtml(parseInline(h), existingTitles)}</th>`)
          .join('')}</tr></thead>`;
        const tbody = `<tbody>${block.rows
          .map(
            (row) =>
              `<tr>${block.headers
                .map((_, idx) => `<td>${inlineTokensToHtml(parseInline(row[idx] ?? ''), existingTitles)}</td>`)
                .join('')}</tr>`
          )
          .join('')}</tbody>`;
        return `<table>${thead}${tbody}</table>`;
      }
    }
  });

  return parts.join('');
}

/* -------------------------------------------------------------------------- */
/* Minimal DOM-independent HTML -> Markdown serializer                        */
/* -------------------------------------------------------------------------- */

interface RichTextNode {
  kind: 'text';
  value: string;
}

interface RichElementNode {
  kind: 'element';
  tag: string;
  attrs: Record<string, string>;
  children: RichNode[];
}

type RichNode = RichTextNode | RichElementNode;

const VOID_TAGS = new Set(['br', 'hr', 'input', 'img', 'meta', 'link']);
const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template']);
const BLOCK_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'hr',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
]);

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(raw)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = unescapeHtml(val);
  }
  return attrs;
}

function parseHtmlToNodes(html: string): RichNode[] {
  const cleanedHtml = html.replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const root: RichElementNode = { kind: 'element', tag: 'root', attrs: {}, children: [] };
  const stack: RichElementNode[] = [root];
  const tagRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)(\s[^<>]*?)?\s*\/?>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(cleanedHtml)) !== null) {
    if (match.index > lastIndex) {
      const rawText = cleanedHtml.slice(lastIndex, match.index);
      const text = unescapeHtml(rawText);
      if (text) {
        stack[stack.length - 1].children.push({ kind: 'text', value: text });
      }
    }
    lastIndex = match.index + match[0].length;

    // Ignore HTML comments
    if (match[0].startsWith('<!--')) continue;

    const isClose = match[0].startsWith('</');
    const tag = match[1].toLowerCase();
    if (SKIP_TAGS.has(tag)) continue;
    const selfClosing = match[0].endsWith('/>') || VOID_TAGS.has(tag);

    if (isClose) {
      // Pop back to matching open tag if present
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const attrs = match[2] ? parseAttrs(match[2]) : {};
    const node: RichElementNode = { kind: 'element', tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  if (lastIndex < cleanedHtml.length) {
    const text = unescapeHtml(cleanedHtml.slice(lastIndex));
    if (text) {
      stack[stack.length - 1].children.push({ kind: 'text', value: text });
    }
  }

  return root.children;
}

function rgbToHex(color: string): string | null {
  const trimmed = color.trim().toLowerCase();
  if (HEX_COLOR_RE.test(trimmed)) return trimmed;
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (!rgbMatch) return null;
  const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
}

function parseStyleProp(styleAttr: string | undefined, prop: string): string | null {
  if (!styleAttr) return null;
  const parts = styleAttr.split(';');
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const key = part.slice(0, colonIdx).trim().toLowerCase();
    if (key === prop) {
      return part.slice(colonIdx + 1).trim();
    }
  }
  return null;
}

function domNodeToRichNode(node: Node): RichNode | null {
  if (node.nodeType === 3 /* TEXT_NODE */) {
    const val = node.nodeValue ?? '';
    return val ? { kind: 'text', value: val } : null;
  }
  if (node.nodeType !== 1 /* ELEMENT_NODE */) {
    return null;
  }
  const el = node as HTMLElement;
  const attrs: Record<string, string> = {};
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    attrs[attr.name.toLowerCase()] = attr.value;
  }
  // Keep live checkbox state in sync with attribute
  if (el.tagName.toLowerCase() === 'input') {
    const input = el as HTMLInputElement;
    if (input.type === 'checkbox') {
      if (input.checked) attrs.checked = 'checked';
      else delete attrs.checked;
    }
  }
  const children: RichNode[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = domNodeToRichNode(el.childNodes[i]);
    if (child) children.push(child);
  }
  return {
    kind: 'element',
    tag: el.tagName.toLowerCase(),
    attrs,
    children,
  };
}

function getRawText(nodes: RichNode[]): string {
  return nodes
    .map((n) => (n.kind === 'text' ? n.value : n.tag === 'br' ? '\n' : getRawText(n.children)))
    .join('');
}

function wrapInline(inner: string, open: string, close: string): string {
  if (!inner) return '';
  // Keep leading/trailing whitespace outside markers so Markdown parses cleanly
  const lead = inner.match(/^\s+/)?.[0] ?? '';
  const trail = inner.match(/\s+$/)?.[0] ?? '';
  const core = inner.slice(lead.length, inner.length - trail.length);
  if (!core) return inner;
  return `${lead}${open}${core}${close}${trail}`;
}

function serializeInline(nodes: RichNode[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') {
      // Convert non-breaking spaces from contentEditable into standard spaces
      out += node.value.replace(/\u00a0/g, ' ');
      continue;
    }

    const { tag, attrs, children } = node;

    if (tag === 'input') continue;

    if (tag === 'br') {
      out += '\n';
      continue;
    }

    // Wiki-link pill
    if (attrs['data-wikilink']) {
      const target = attrs['data-wikilink'].trim();
      const visible = getRawText(children).replace(/\u00a0/g, ' ').trim();
      if (!target) {
        out += visible;
      } else if (!visible || visible === target) {
        out += `[[${target}]]`;
      } else {
        out += `[[${target}|${visible}]]`;
      }
      continue;
    }

    // Inline #tag chip
    if (attrs['data-tag']) {
      const text = getRawText(children).replace(/\u00a0/g, ' ').trim();
      const cleanTag = (text.startsWith('#') ? text.slice(1) : text) || attrs['data-tag'];
      out += `#${cleanTag}`;
      continue;
    }

    if (tag === 'code') {
      const raw = getRawText(children).replace(/\u00a0/g, ' ');
      if (!raw) continue;
      out += `\`${raw}\``;
      continue;
    }

    if (tag === 'a') {
      const href = (attrs.href ?? '').trim();
      const label = serializeInline(children).trim() || href;
      if (href && isSafeUrl(href)) {
        out += `[${label}](${href})`;
      } else {
        out += label;
      }
      continue;
    }

    let inner = serializeInline(children);

    if (tag === 'strong' || tag === 'b') {
      out += wrapInline(inner, '**', '**');
      continue;
    }
    if (tag === 'em' || tag === 'i') {
      out += wrapInline(inner, '*', '*');
      continue;
    }
    if (tag === 'u') {
      out += wrapInline(inner, '<u>', '</u>');
      continue;
    }
    if (tag === 'del' || tag === 's' || tag === 'strike') {
      out += wrapInline(inner, '~~', '~~');
      continue;
    }
    if (tag === 'mark') {
      const bgAttr = attrs['data-md-bg'];
      const styleBg = parseStyleProp(attrs.style, 'background-color');
      const hexBg = bgAttr ? rgbToHex(bgAttr) : styleBg ? rgbToHex(styleBg) : null;
      if (attrs['data-md-highlight'] === 'true' || !hexBg) {
        out += wrapInline(inner, '==', '==');
      } else {
        out += wrapInline(inner, `<mark style="background-color:${hexBg}">`, '</mark>');
      }
      continue;
    }

    if (tag === 'span') {
      const colorAttr = attrs['data-md-color'];
      const styleColor = parseStyleProp(attrs.style, 'color');
      const hexColor = colorAttr ? rgbToHex(colorAttr) : styleColor ? rgbToHex(styleColor) : null;
      const fontWeight = parseStyleProp(attrs.style, 'font-weight');
      const fontStyle = parseStyleProp(attrs.style, 'font-style');
      const textDeco = parseStyleProp(attrs.style, 'text-decoration') ?? '';

      if (hexColor) {
        inner = wrapInline(inner, `<span style="color:${hexColor}">`, '</span>');
      }
      if (textDeco.includes('underline')) {
        inner = wrapInline(inner, '<u>', '</u>');
      }
      if (textDeco.includes('line-through')) {
        inner = wrapInline(inner, '~~', '~~');
      }
      if (fontStyle === 'italic') {
        inner = wrapInline(inner, '*', '*');
      }
      if (fontWeight === 'bold' || Number(fontWeight) >= 600) {
        inner = wrapInline(inner, '**', '**');
      }
      out += inner;
      continue;
    }

    // Fallback for font tags or unknown inline wrappers
    out += inner;
  }
  return out;
}

function getListItemCheckboxState(li: RichElementNode): { isTask: boolean; checked: boolean } {
  if (li.attrs['data-task'] === 'true') {
    const input = li.children.find(
      (c): c is RichElementNode =>
        c.kind === 'element' && c.tag === 'input' && (c.attrs.type ?? '').toLowerCase() === 'checkbox'
    );
    const checked = input ? 'checked' in input.attrs : li.attrs['data-checked'] === 'true';
    return { isTask: true, checked };
  }
  const input = li.children.find(
    (c): c is RichElementNode =>
      c.kind === 'element' && c.tag === 'input' && (c.attrs.type ?? '').toLowerCase() === 'checkbox'
  );
  if (input) {
    return { isTask: true, checked: 'checked' in input.attrs };
  }
  return { isTask: false, checked: false };
}

function serializeList(listEl: RichElementNode, ordered: boolean, depth = 0): string {
  const indent = '  '.repeat(depth);
  const lines: string[] = [];
  let idx = 1;

  for (const child of listEl.children) {
    if (child.kind !== 'element' || child.tag !== 'li') continue;
    const nestedLists: RichElementNode[] = [];
    const inlineChildren: RichNode[] = [];
    for (const c of child.children) {
      if (c.kind === 'element' && (c.tag === 'ul' || c.tag === 'ol')) {
        nestedLists.push(c);
      } else {
        inlineChildren.push(c);
      }
    }

    const text = serializeInline(inlineChildren).replace(/\n+/g, ' ').replace(/\s+$/, '');
    const taskState = getListItemCheckboxState(child);
    if (!ordered && taskState.isTask) {
      lines.push(`${indent}- [${taskState.checked ? 'x' : ' '}] ${text}`);
    } else if (ordered) {
      lines.push(`${indent}${idx++}. ${text}`);
    } else {
      lines.push(`${indent}- ${text}`);
    }

    for (const nested of nestedLists) {
      const nestedMd = serializeList(nested, nested.tag === 'ol', depth + 1);
      if (nestedMd) lines.push(nestedMd);
    }
  }

  return lines.join('\n');
}

function serializeTable(tableEl: RichElementNode): string {
  const rows: RichElementNode[] = [];
  const collectRows = (node: RichElementNode) => {
    for (const child of node.children) {
      if (child.kind !== 'element') continue;
      if (child.tag === 'tr') rows.push(child);
      else if (child.tag === 'thead' || child.tag === 'tbody' || child.tag === 'tfoot') {
        collectRows(child);
      }
    }
  };
  collectRows(tableEl);
  if (rows.length === 0) return '';

  const matrix = rows.map((tr) =>
    tr.children
      .filter((c): c is RichElementNode => c.kind === 'element' && (c.tag === 'th' || c.tag === 'td'))
      .map((cell) => serializeInline(cell.children).replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim())
  );
  const colCount = Math.max(...matrix.map((r) => r.length), 0);
  if (colCount === 0) return '';

  const padRow = (row: string[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => row[i] ?? '').join(' | ')} |`;

  const lines = [padRow(matrix[0]), `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`];
  for (let i = 1; i < matrix.length; i++) {
    lines.push(padRow(matrix[i]));
  }
  return lines.join('\n');
}

function cleanBlockLine(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/^\n+|\n+$/g, '');
}

function serializeBlocks(nodes: RichNode[]): string[] {
  const blocks: string[] = [];
  let inlineBuffer: RichNode[] = [];

  const flushInline = () => {
    if (inlineBuffer.length === 0) return;
    const raw = serializeInline(inlineBuffer);
    inlineBuffer = [];
    // Treat standalone <br> placeholder as empty line skip
    const trimmed = raw.replace(/\u00a0/g, ' ').trim();
    if (trimmed) {
      blocks.push(raw.replace(/\u00a0/g, ' ').replace(/^\n+|\n+$/g, ''));
    }
  };

  for (const node of nodes) {
    if (node.kind === 'text' || !BLOCK_TAGS.has(node.tag)) {
      inlineBuffer.push(node);
      continue;
    }

    flushInline();

    const { tag, attrs, children } = node;

    // Ignore non-editable code block header bars (language badge, Format, Copy)
    if (attrs['data-rich-code-header'] === 'true') {
      continue;
    }

    if (attrs['data-rich-code-block'] === 'true') {
      const preEl = children.find((c): c is RichElementNode => c.kind === 'element' && c.tag === 'pre');
      if (preEl) {
        const lang = (preEl.attrs['data-code-lang'] ?? attrs['data-code-lang'] ?? '').trim();
        const codeEl = preEl.children.find(
          (c): c is RichElementNode => c.kind === 'element' && c.tag === 'code'
        );
        const codeText = (codeEl ? getRawText(codeEl.children) : getRawText(preEl.children))
          .replace(/\u00a0/g, ' ')
          .replace(/\n$/, '');
        blocks.push(`\`\`\`${lang}\n${codeText}\n\`\`\``);
        continue;
      }
      continue;
    }

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      const content = cleanBlockLine(serializeInline(children)).trim();
      if (content) {
        blocks.push(`${'#'.repeat(level)} ${content}`);
      }
      continue;
    }

    if (tag === 'hr') {
      blocks.push('---');
      continue;
    }

    if (tag === 'pre') {
      const lang = (attrs['data-code-lang'] ?? '').trim();
      const codeEl = children.find((c): c is RichElementNode => c.kind === 'element' && c.tag === 'code');
      const codeText = (codeEl ? getRawText(codeEl.children) : getRawText(children))
        .replace(/\u00a0/g, ' ')
        .replace(/\n$/, '');
      blocks.push(`\`\`\`${lang}\n${codeText}\n\`\`\``);
      continue;
    }

    if (tag === 'blockquote') {
      const innerBlocks = serializeBlocks(children);
      const quoteLines =
        innerBlocks.length > 0
          ? innerBlocks.join('\n').split('\n')
          : cleanBlockLine(serializeInline(children)).split('\n');
      blocks.push(quoteLines.map((l) => (l ? `> ${l}` : '>')).join('\n'));
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const md = serializeList(node, tag === 'ol', 0);
      if (md) blocks.push(md);
      continue;
    }

    if (tag === 'table') {
      const md = serializeTable(node);
      if (md) blocks.push(md);
      continue;
    }

    if (tag === 'p' || tag === 'div') {
      // If a div wraps nested block elements (common in Chrome paste), recurse
      const hasChildBlock = children.some((c) => c.kind === 'element' && BLOCK_TAGS.has(c.tag));
      if (hasChildBlock) {
        blocks.push(...serializeBlocks(children));
        continue;
      }
      const line = cleanBlockLine(serializeInline(children));
      if (line.trim()) {
        blocks.push(line);
      }
      continue;
    }

    // Fallback for stray tr/td/thead/tbody
    blocks.push(...serializeBlocks(children));
  }

  flushInline();
  return blocks;
}

/**
 * Convert an HTML string (pure, works in both Node tests and browser) back to Markdown.
 */
export function richHtmlToMarkdown(html: string): string {
  if (!html || !html.trim()) return '';
  const nodes = parseHtmlToNodes(html);
  return serializeBlocks(nodes).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Convert a live browser contentEditable root element back to Markdown.
 */
export function richDomToMarkdown(root: HTMLElement): string {
  const nodes: RichNode[] = [];
  for (let i = 0; i < root.childNodes.length; i++) {
    const parsed = domNodeToRichNode(root.childNodes[i]);
    if (parsed) nodes.push(parsed);
  }
  return serializeBlocks(nodes).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}
