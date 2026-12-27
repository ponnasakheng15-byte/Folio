import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import {
  parseInline,
  parseMarkdownBlocks,
  type InlineToken,
  type MarkdownBlock,
} from '../utils/markdown';
import { normalizeTitle } from '../utils/vault';
import {
  canPrettierFormat,
  formatCodeWithPrettier,
  highlightCode,
} from '../utils/codeHighlight';

interface MarkdownPreviewProps {
  content: string;
  existingTitles: Set<string>;
  autoFormatCode?: boolean;
  onOpenWikiLink: (title: string) => void;
  onSelectTag: (tag: string) => void;
  onToggleTask?: (lineIndex: number) => void;
  onNotify?: (message: string) => void;
  onReplaceCodeBlock?: (originalCode: string, formattedCode: string, blockLine: number) => void;
}

function CodeBlock({
  language,
  code,
  line,
  autoFormatCode,
  onNotify,
  onReplaceCodeBlock,
}: {
  language: string;
  code: string;
  line: number;
  autoFormatCode?: boolean;
  onNotify?: (message: string) => void;
  onReplaceCodeBlock?: (originalCode: string, formattedCode: string, blockLine: number) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [formatting, setFormatting] = useState(false);
  const [displayCode, setDisplayCode] = useState(code);

  useEffect(() => {
    setDisplayCode(code);
  }, [code]);

  const highlighted = useMemo(
    () => highlightCode(displayCode, language),
    [displayCode, language]
  );

  const effectiveLang = highlighted.language || language || 'plain';
  const formattable = canPrettierFormat(effectiveLang);

  useEffect(() => {
    if (!autoFormatCode || !formattable) return;
    let cancelled = false;
    formatCodeWithPrettier(code, effectiveLang).then((res) => {
      if (!cancelled && res.ok && res.formatted !== code) {
        setDisplayCode(res.formatted);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [autoFormatCode, code, effectiveLang, formattable]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      onNotify?.('Unable to access clipboard.');
    }
  };

  const handleFormat = async () => {
    if (formatting) return;
    setFormatting(true);
    const res = await formatCodeWithPrettier(displayCode, effectiveLang);
    setFormatting(false);
    if (res.ok) {
      setDisplayCode(res.formatted);
      if (onReplaceCodeBlock && res.formatted !== code) {
        onReplaceCodeBlock(code, res.formatted, line);
      }
      onNotify?.(res.formatted === code ? 'Code is already cleanly formatted' : `Formatted ${effectiveLang}`);
    } else {
      onNotify?.(res.error ?? 'Could not format code snippet');
    }
  };

  return (
    <div className="my-5 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-1.5 text-xs text-[var(--text-muted)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono font-medium text-[var(--text-secondary)]">
            {effectiveLang}
          </span>
          {highlighted.autoDetected && effectiveLang !== 'plain' && (
            <span className="font-mono text-[10px] text-[var(--text-faint)]">auto</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleFormat}
            disabled={!formattable || formatting}
            aria-label="Format code block"
            title={
              formattable
                ? `Format ${effectiveLang} with Prettier`
                : `Formatting unavailable for ${effectiveLang}`
            }
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3 w-3 text-[var(--accent-text)]" />
            <span>{formatting ? 'Formatting…' : 'Format'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? 'Code copied' : 'Copy code block'}
            className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[0.86em] leading-relaxed">
        <code
          className={`hljs language-${effectiveLang}`}
          // Output is strictly generated by highlight.js which HTML-escapes all source code tokens
          dangerouslySetInnerHTML={{ __html: highlighted.html }}
        />
      </pre>
    </div>
  );
}

function renderInlineTokens(
  tokens: InlineToken[],
  keyPrefix: string,
  existingTitles: Set<string>,
  onOpenWikiLink: (title: string) => void,
  onSelectTag: (tag: string) => void
): ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case 'text':
        return <span key={key}>{token.value}</span>;
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-[var(--text-heading)]">
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic text-[var(--text-secondary)]">
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </em>
        );
      case 'strike':
        return (
          <del key={key} className="text-[var(--text-muted)] line-through">
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </del>
        );
      case 'underline':
        return (
          <u key={key} className="underline decoration-1 underline-offset-[3px] text-[var(--text-heading)]">
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </u>
        );
      case 'highlight':
        return (
          <mark
            key={key}
            data-md-highlight="true"
            className="rounded-sm bg-[var(--accent-soft)] px-1 py-0.5"
          >
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </mark>
        );
      case 'styled':
        return token.styleKind === 'color' ? (
          <span key={key} data-md-color={token.color} style={{ color: token.color }}>
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </span>
        ) : (
          <mark
            key={key}
            data-md-bg={token.color}
            style={{ backgroundColor: token.color }}
            className="rounded-sm px-1 py-0.5"
          >
            {renderInlineTokens(token.children, key, existingTitles, onOpenWikiLink, onSelectTag)}
          </mark>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded bg-[var(--bg-code)] border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--accent-text)]"
          >
            {token.value}
          </code>
        );
      case 'wikilink': {
        const exists = existingTitles.has(normalizeTitle(token.target));
        return (
          <button
            key={key}
            type="button"
            onClick={() => onOpenWikiLink(token.target)}
            title={exists ? `Open "${token.target}"` : `Create "${token.target}"`}
            className={`inline cursor-pointer rounded-sm font-medium underline underline-offset-4 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              exists
                ? 'text-[var(--accent-text)] decoration-[var(--accent)]/55 hover:opacity-85'
                : 'text-[var(--accent-muted)] decoration-dashed decoration-[var(--accent)]/50 hover:text-[var(--accent-text)]'
            }`}
          >
            {token.alias}
          </button>
        );
      }
      case 'tag':
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelectTag(token.tag)}
            className="inline cursor-pointer rounded-sm text-[var(--accent-text)] transition-colors duration-150 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            #{token.tag}
          </button>
        );
      case 'link':
        return (
          <a
            key={key}
            href={token.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--link-external)] underline underline-offset-4 opacity-90 transition-opacity duration-150 hover:opacity-100"
          >
            {token.label}
          </a>
        );
    }
  });
}

function renderBlock(
  block: MarkdownBlock,
  idx: number,
  existingTitles: Set<string>,
  autoFormatCode: boolean | undefined,
  onOpenWikiLink: (title: string) => void,
  onSelectTag: (tag: string) => void,
  onToggleTask?: (lineIndex: number) => void,
  onNotify?: (message: string) => void,
  onReplaceCodeBlock?: (originalCode: string, formattedCode: string, blockLine: number) => void
): ReactNode {
  const inline = (text: string, prefix: string) =>
    renderInlineTokens(parseInline(text), prefix, existingTitles, onOpenWikiLink, onSelectTag);

  switch (block.type) {
    case 'heading': {
      const headingClasses: Record<number, string> = {
        1: 'mt-2 mb-4 text-[1.8em] font-semibold tracking-tight leading-[1.45] text-[var(--text-heading)] text-balance',
        2: 'mt-8 mb-3 border-b border-[var(--border-subtle)] pb-2 text-[1.35em] font-semibold tracking-tight text-[var(--text-heading)]',
        3: 'mt-6 mb-2.5 text-[1.12em] font-semibold text-[var(--text-heading)]',
        4: 'mt-5 mb-2 text-[1em] font-semibold text-[var(--text-primary)]',
        5: 'mt-4 mb-1.5 text-[0.92em] font-semibold text-[var(--text-secondary)]',
        6: 'mt-4 mb-1.5 text-[0.88em] font-medium text-[var(--text-muted)]',
      };
      const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      return (
        <Tag key={`h-${idx}`} className={headingClasses[block.level]}>
          {inline(block.text, `h-${idx}`)}
        </Tag>
      );
    }
    case 'paragraph': {
      const lines = block.text.split('\n');
      return (
        <p key={`p-${idx}`} className="my-3.5 text-[var(--text-primary)]">
          {lines.map((l, lIdx) => (
            <span key={`pl-${idx}-${lIdx}`}>
              {lIdx > 0 && <br />}
              {inline(l, `p-${idx}-${lIdx}`)}
            </span>
          ))}
        </p>
      );
    }
    case 'code':
      return (
        <CodeBlock
          key={`c-${idx}`}
          language={block.language}
          code={block.code}
          line={block.line}
          autoFormatCode={autoFormatCode}
          onNotify={onNotify}
          onReplaceCodeBlock={onReplaceCodeBlock}
        />
      );
    case 'hr':
      return <hr key={`hr-${idx}`} className="my-7 border-t border-[var(--border-subtle)]" />;
    case 'blockquote':
      return (
        <blockquote
          key={`bq-${idx}`}
          className="my-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-blockquote)] px-5 py-3.5 text-[var(--text-secondary)]"
        >
          {block.lines.map((line, lIdx) => (
            <p key={`bq-${idx}-${lIdx}`} className={lIdx > 0 ? 'mt-2' : ''}>
              {inline(line, `bq-${idx}-${lIdx}`)}
            </p>
          ))}
        </blockquote>
      );
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      const hasTasks = block.items.some((item) => item.task);
      return (
        <ListTag
          key={`l-${idx}`}
          className={`my-3.5 space-y-1.5 text-[var(--text-primary)] ${
            hasTasks
              ? 'list-none pl-0'
              : block.ordered
                ? 'list-decimal pl-6 marker:text-[var(--text-muted)]'
                : 'list-disc pl-6 marker:text-[var(--text-faint)]'
          }`}
        >
          {block.items.map((item, itemIdx) => {
            const paddingStyle =
              item.indent > 0 ? { marginLeft: `${Math.min(item.indent, 4) * 1.25}rem` } : undefined;
            if (item.task) {
              return (
                <li
                  key={`li-${idx}-${itemIdx}`}
                  style={paddingStyle}
                  className="flex items-start gap-2.5"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(item.checked)}
                    onChange={() => onToggleTask?.(item.line)}
                    aria-label={item.text}
                    style={{ accentColor: 'var(--accent)' }}
                    className="mt-[0.35em] h-4 w-4 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-[var(--bg-input)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  />
                  <span
                    className={
                      item.checked
                        ? 'text-[var(--text-muted)] line-through'
                        : 'text-[var(--text-primary)]'
                    }
                  >
                    {inline(item.text, `li-${idx}-${itemIdx}`)}
                  </span>
                </li>
              );
            }
            return (
              <li key={`li-${idx}-${itemIdx}`} style={paddingStyle}>
                {inline(item.text, `li-${idx}-${itemIdx}`)}
              </li>
            );
          })}
        </ListTag>
      );
    }
    case 'table':
      return (
        <div
          key={`t-${idx}`}
          className="my-5 overflow-x-auto rounded-lg border border-[var(--border-subtle)]"
        >
          <table className="w-full border-collapse text-left text-[0.9em]">
            <thead className="bg-[var(--bg-surface)] text-[var(--text-heading)]">
              <tr>
                {block.headers.map((header, hIdx) => (
                  <th
                    key={`th-${idx}-${hIdx}`}
                    className="border-b border-[var(--border-subtle)] px-4 py-2.5 font-medium"
                  >
                    {inline(header, `th-${idx}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {block.rows.map((row, rIdx) => (
                <tr key={`tr-${idx}-${rIdx}`} className="transition-colors duration-150 hover:bg-[var(--bg-hover)]">
                  {block.headers.map((_h, cIdx) => (
                    <td
                      key={`td-${idx}-${rIdx}-${cIdx}`}
                      className={`px-4 py-2.5 text-[var(--text-secondary)] ${
                        cIdx === 0 ? 'whitespace-nowrap' : ''
                      }`}
                    >
                      {inline(row[cIdx] ?? '', `td-${idx}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export const MarkdownPreview = memo(function MarkdownPreview({
  content,
  existingTitles,
  autoFormatCode,
  onOpenWikiLink,
  onSelectTag,
  onToggleTask,
  onNotify,
  onReplaceCodeBlock,
}: MarkdownPreviewProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  if (!content.trim()) {
    return (
      <div
        spellCheck={false}
        className="editor-prose mx-auto py-12 text-[var(--text-muted)]"
      >
        Start writing Markdown to see a live preview here. Use{' '}
        <code className="rounded border border-[var(--border-subtle)] bg-[var(--bg-code)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--accent-text)]">
          [[Note Title]]
        </code>{' '}
        to link notes or{' '}
        <code className="rounded border border-[var(--border-subtle)] bg-[var(--bg-code)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--accent-text)]">
          #tag
        </code>{' '}
        to categorize.
      </div>
    );
  }

  return (
    <article
      spellCheck={false}
      className="editor-prose mx-auto w-full pb-24 transition-[max-width] duration-150"
    >
      {blocks.map((block, idx) =>
        renderBlock(
          block,
          idx,
          existingTitles,
          autoFormatCode,
          onOpenWikiLink,
          onSelectTag,
          onToggleTask,
          onNotify,
          onReplaceCodeBlock
        )
      )}
    </article>
  );
});
