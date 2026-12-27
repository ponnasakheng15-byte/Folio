import hljs from 'highlight.js/lib/core';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import markdown from 'highlight.js/lib/languages/markdown';
import yaml from 'highlight.js/lib/languages/yaml';

// Register core languages for fast, lightweight client-side highlighting and auto-detection
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('css', css);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('jsx', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('tsx', typescript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('shell', bash);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('yml', yaml);

const DISPLAY_NAME_MAP: Record<string, string> = {
  xml: 'html',
  html: 'html',
  css: 'css',
  javascript: 'javascript',
  js: 'javascript',
  jsx: 'jsx',
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'tsx',
  json: 'json',
  python: 'python',
  py: 'python',
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  sql: 'sql',
  markdown: 'markdown',
  md: 'markdown',
  yaml: 'yaml',
  yml: 'yaml',
};

export interface HighlightResult {
  html: string;
  language: string;
  autoDetected: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function heuristicDetectLanguage(code: string): string | null {
  const trimmed = code.trim();
  if (!trimmed) return null;
  if (/^<!DOCTYPE html>/i.test(trimmed) || /<(html|head|body|div|main|section|span|h[1-6]|p|button|script)\b/i.test(trimmed)) {
    return 'html';
  }
  if (/^\s*\{[\s\S]*\}\s*$/.test(trimmed) || /^\s*\[[\s\S]*\]\s*$/.test(trimmed)) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Not valid JSON
    }
  }
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|WITH)\b/im.test(trimmed)) {
    return 'sql';
  }
  if (/^\s*(def |class |import |from .+ import |if __name__)/m.test(trimmed)) {
    return 'python';
  }
  if (/(interface |type \w+\s*=|:\s*(string|number|boolean|Record<))/.test(trimmed)) {
    return 'typescript';
  }
  if (/(const |let |var |function |=>|console\.log|export )/.test(trimmed)) {
    return 'javascript';
  }
  if (/^\s*[.#a-zA-Z0-9_-]+\s*\{[^}]*:[^}]*\}/m.test(trimmed)) {
    return 'css';
  }
  if (/^\s*(#!\/bin\/|npm |git |cd |mkdir |echo |curl )/m.test(trimmed)) {
    return 'bash';
  }
  return null;
}

export function normalizeLanguageLabel(lang: string): string {
  const key = lang.trim().toLowerCase();
  return DISPLAY_NAME_MAP[key] ?? key;
}

export function highlightCode(code: string, requestedLang?: string): HighlightResult {
  const rawLang = (requestedLang ?? '').trim().toLowerCase();

  if (rawLang && hljs.getLanguage(rawLang)) {
    const result = hljs.highlight(code, { language: rawLang, ignoreIllegals: true });
    return {
      html: result.value,
      language: normalizeLanguageLabel(rawLang),
      autoDetected: false,
    };
  }

  if (rawLang) {
    return {
      html: escapeHtml(code),
      language: rawLang,
      autoDetected: false,
    };
  }

  // First try fast heuristic detection so HTML/JSON/TS/SQL feel accurate even on short snippets
  const guessed = heuristicDetectLanguage(code);
  if (guessed && hljs.getLanguage(guessed)) {
    const result = hljs.highlight(code, { language: guessed, ignoreIllegals: true });
    return {
      html: result.value,
      language: normalizeLanguageLabel(guessed),
      autoDetected: true,
    };
  }

  try {
    const auto = hljs.highlightAuto(code);
    if (auto.language) {
      return {
        html: auto.value,
        language: normalizeLanguageLabel(auto.language),
        autoDetected: true,
      };
    }
  } catch {
    // Fallback cleanly below
  }

  return {
    html: escapeHtml(code),
    language: 'plain',
    autoDetected: true,
  };
}

export interface FormatCodeResult {
  ok: boolean;
  formatted: string;
  parserUsed?: string;
  error?: string;
}

function getPrettierParser(lang: string): string | null {
  const norm = normalizeLanguageLabel(lang);
  switch (norm) {
    case 'html':
    case 'xml':
      return 'html';
    case 'css':
      return 'css';
    case 'javascript':
    case 'jsx':
      return 'babel';
    case 'typescript':
    case 'tsx':
      return 'typescript';
    case 'json':
      return 'json';
    case 'markdown':
      return 'markdown';
    default:
      return null;
  }
}

export function canPrettierFormat(lang: string): boolean {
  return getPrettierParser(lang) !== null;
}

const HTML_BLOCK_TAGS = new Set([
  'html',
  'head',
  'meta',
  'title',
  'link',
  'style',
  'script',
  'body',
  'main',
  'header',
  'footer',
  'nav',
  'section',
  'article',
  'aside',
  'div',
  'form',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'blockquote',
  'figure',
  'figcaption',
]);

const HTML_VOID_TAGS = new Set(['meta', 'link', 'br', 'hr', 'img', 'input', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr']);

/**
 * Expands compact HTML tags like `<head><meta ...><title>Hi</title></head>`
 * onto cleanly indented lines even when shorter than printWidth.
 */
export function expandCompactHtml(html: string, tabWidth = 2): string {
  const normalized = html.replace(/>\s+</g, '><').trim();
  const tokens = normalized.match(/<!DOCTYPE[^>]*>|<!--[\s\S]*?-->|<\/?[a-zA-Z0-9:-]+(?:\s[^<>]*?)?\/?>|[^<]+/gi);
  if (!tokens || tokens.length === 0) return html;

  const lines: string[] = [];
  let depth = 0;
  const pad = () => ' '.repeat(Math.max(0, depth) * tabWidth);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^<!DOCTYPE/i.test(token) || /^<!--/.test(token)) {
      lines.push(`${pad()}${token.trim()}`);
      continue;
    }

    const openMatch = token.match(/^<([a-zA-Z0-9:-]+)(?:\s[^<>]*?)?(\/?)>$/);
    if (openMatch) {
      const tag = openMatch[1].toLowerCase();
      const selfClose = openMatch[2] === '/' || HTML_VOID_TAGS.has(tag);

      // Keep simple `<tag>short text</tag>` on one indented line when text contains no nested tags
      const next = tokens[i + 1];
      const nextNext = tokens[i + 2];
      if (
        !selfClose &&
        HTML_BLOCK_TAGS.has(tag) &&
        next &&
        !next.startsWith('<') &&
        nextNext &&
        new RegExp(`^<\\/${tag}>$`, 'i').test(nextNext)
      ) {
        const text = next.trim();
        if (text.length <= 72 && !text.includes('\n')) {
          lines.push(`${pad()}${token}${text}${nextNext}`);
          i += 2;
          continue;
        }
      }

      lines.push(`${pad()}${token}`);
      if (!selfClose && HTML_BLOCK_TAGS.has(tag)) {
        depth += 1;
      }
      continue;
    }

    const closeMatch = token.match(/^<\/([a-zA-Z0-9:-]+)>$/);
    if (closeMatch) {
      const tag = closeMatch[1].toLowerCase();
      if (HTML_BLOCK_TAGS.has(tag)) {
        depth = Math.max(0, depth - 1);
      }
      lines.push(`${pad()}${token}`);
      continue;
    }

    const text = token.trim();
    if (text) {
      lines.push(`${pad()}${text}`);
    }
  }

  return lines.join('\n');
}

/**
 * Format code safely in the browser using lazy-loaded Prettier standalone + plugins
 * so initial app load stays instant and zero Node polyfills are needed.
 */
export async function formatCodeWithPrettier(code: string, lang: string): Promise<FormatCodeResult> {
  const parser = getPrettierParser(lang);
  if (!parser) {
    return {
      ok: false,
      formatted: code,
      error: `Formatting isn't available for "${lang || 'plain'}" blocks.`,
    };
  }

  try {
    const prettier = await import('prettier/standalone');
    const plugins: unknown[] = [];

    if (parser === 'html') {
      const htmlPlugin = await import('prettier/plugins/html');
      plugins.push(htmlPlugin.default ?? htmlPlugin);
    } else if (parser === 'css') {
      const cssPlugin = await import('prettier/plugins/postcss');
      plugins.push(cssPlugin.default ?? cssPlugin);
    } else if (parser === 'babel' || parser === 'json') {
      const babelPlugin = await import('prettier/plugins/babel');
      const estreePlugin = await import('prettier/plugins/estree');
      plugins.push(babelPlugin.default ?? babelPlugin, estreePlugin.default ?? estreePlugin);
    } else if (parser === 'typescript') {
      const tsPlugin = await import('prettier/plugins/typescript');
      const estreePlugin = await import('prettier/plugins/estree');
      plugins.push(tsPlugin.default ?? tsPlugin, estreePlugin.default ?? estreePlugin);
    } else if (parser === 'markdown') {
      const mdPlugin = await import('prettier/plugins/markdown');
      plugins.push(mdPlugin.default ?? mdPlugin);
    }

    const source = parser === 'html' ? expandCompactHtml(code, 2) : code;

    const formatted = await prettier.format(source, {
      parser,
      plugins: plugins as NonNullable<Parameters<typeof prettier.format>[1]>['plugins'],
      printWidth: 80,
      tabWidth: 2,
      semi: true,
      singleQuote: true,
      htmlWhitespaceSensitivity: 'ignore',
      bracketSameLine: false,
    });

    const cleaned = formatted.replace(/\n$/, '');
    return {
      ok: true,
      formatted: parser === 'html' && !cleaned.includes('\n') ? expandCompactHtml(cleaned, 2) : cleaned,
      parserUsed: parser,
    };
  } catch (err) {
    if (parser === 'html') {
      return {
        ok: true,
        formatted: expandCompactHtml(code, 2),
        parserUsed: 'html-fallback',
      };
    }
    return {
      ok: false,
      formatted: code,
      error: err instanceof Error ? err.message.split('\n')[0] : 'Could not format code snippet.',
    };
  }
}
