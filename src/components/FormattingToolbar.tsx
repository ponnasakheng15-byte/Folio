import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Check,
  ChevronDown,
  Code2,
  FileCode2,
  Highlighter,
  Italic,
  Link,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Palette,
  Quote,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react';
import {
  CURATED_HIGHLIGHT_COLORS,
  CURATED_TEXT_COLORS,
  type ActiveFormats,
  type HeadingLevel,
  type ListPrefixKind,
} from '../utils/formatting';

interface FormattingToolbarProps {
  active: ActiveFormats;
  onToggleInline: (marker: string, fallback: string) => void;
  onToggleUnderline: () => void;
  onSetHeading: (level: HeadingLevel) => void;
  onToggleList: (kind: ListPrefixKind) => void;
  onInsertCodeBlock: () => void;
  onInsertLink: () => void;
  onInsertWikiLink: () => void;
  onInsertRule: () => void;
  onApplyColor: (kind: 'text' | 'highlight', hexColor: string | null) => void;
}

const HEADING_OPTIONS: { level: HeadingLevel; label: string; short: string; hint: string }[] = [
  { level: 0, label: 'Paragraph', short: 'P', hint: 'Normal body text' },
  { level: 1, label: 'Heading 1', short: 'H1', hint: '# Title' },
  { level: 2, label: 'Heading 2', short: 'H2', hint: '## Section' },
  { level: 3, label: 'Heading 3', short: 'H3', hint: '### Subsection' },
  { level: 4, label: 'Heading 4', short: 'H4', hint: '#### Detail' },
];

export function FormattingToolbar({
  active,
  onToggleInline,
  onToggleUnderline,
  onSetHeading,
  onToggleList,
  onInsertCodeBlock,
  onInsertLink,
  onInsertWikiLink,
  onInsertRule,
  onApplyColor,
}: FormattingToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'heading' | 'color' | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [colorTab, setColorTab] = useState<'text' | 'highlight'>('text');
  const [customHex, setCustomHex] = useState('#71717a');
  const barRef = useRef<HTMLDivElement>(null);

  const toggleMenu = (kind: 'heading' | 'color', trigger: HTMLButtonElement) => {
    if (openMenu === kind) {
      setOpenMenu(null);
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const menuWidth = kind === 'heading' ? 192 : 240;
    const clampedLeft = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    setMenuPos({ top: rect.bottom + 6, left: clampedLeft });
    setOpenMenu(kind);
  };

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openMenu]);

  const currentHeading = HEADING_OPTIONS.find((h) => h.level === active.headingLevel) ?? HEADING_OPTIONS[0];

  const btnClass = (isActive: boolean) =>
    `motion-press flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
      isActive
        ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
        : 'border-transparent text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
    }`;

  const divider = (
    <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />
  );

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Formatting toolbar"
      className="surface-header relative flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[var(--border-subtle)] px-3 py-1.5 sm:px-5 transition-colors duration-200"
    >
      {/* Heading Dropdown */}
      <div className="relative shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => toggleMenu('heading', e.currentTarget)}
          aria-haspopup="menu"
          aria-expanded={openMenu === 'heading'}
          aria-label={`Text style: ${currentHeading.label}`}
          title="Heading / Paragraph style"
          className={`motion-press flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
            active.headingLevel > 0 || openMenu === 'heading'
              ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
          }`}
        >
          <span className="font-mono text-[11px] font-semibold">
            {currentHeading.level === 0 ? 'Text' : currentHeading.short}
          </span>
          <ChevronDown className="h-3 w-3 opacity-70" />
        </button>

        {openMenu === 'heading' && (
          <div
            role="menu"
            aria-label="Heading level"
            style={{ top: menuPos.top, left: menuPos.left }}
            className="animate-popover surface-popover fixed z-40 w-48 overflow-hidden rounded-lg border border-[var(--border-strong)] p-1 shadow-xl shadow-black/45"
          >
            {HEADING_OPTIONS.map((opt) => {
              const selected = active.headingLevel === opt.level;
              return (
                <button
                  key={opt.level}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSetHeading(opt.level);
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors ${
                    selected
                      ? 'bg-[var(--accent-soft)] text-[var(--text-heading)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-6 font-mono text-[11px] font-semibold text-[var(--accent-text)]">
                      {opt.short}
                    </span>
                    <span className="text-[13px] font-medium">{opt.label}</span>
                  </span>
                  {selected ? (
                    <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  ) : (
                    <span className="font-mono text-[10px] text-[var(--text-faint)]">{opt.hint}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {divider}

      {/* Inline Emphasis */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleInline('**', 'bold text')}
        aria-label="Bold"
        aria-pressed={active.bold}
        title="Bold (Ctrl/Cmd + B)"
        className={btnClass(active.bold)}
      >
        <Bold className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleInline('*', 'italic text')}
        aria-label="Italic"
        aria-pressed={active.italic}
        title="Italic (Ctrl/Cmd + I)"
        className={btnClass(active.italic)}
      >
        <Italic className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleUnderline}
        aria-label="Underline"
        aria-pressed={active.underline}
        title="Underline (Ctrl/Cmd + U)"
        className={btnClass(active.underline)}
      >
        <Underline className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleInline('~~', 'strikethrough')}
        aria-label="Strikethrough"
        aria-pressed={active.strikethrough}
        title="Strikethrough (Ctrl/Cmd + Shift + X)"
        className={btnClass(active.strikethrough)}
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleInline('==', 'highlighted text')}
        aria-label="Highlight"
        aria-pressed={active.highlight}
        title="Highlight ==text== (Ctrl/Cmd + Shift + H)"
        className={btnClass(active.highlight)}
      >
        <Highlighter className="h-3.5 w-3.5" />
      </button>

      {/* Text Color & Highlight Color Picker */}
      <div className="relative shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => toggleMenu('color', e.currentTarget)}
          aria-haspopup="dialog"
          aria-expanded={openMenu === 'color'}
          aria-label="Text and highlight colors"
          title="Text color & highlight picker"
          className={btnClass(active.hasTextColor || active.hasBgColor || openMenu === 'color')}
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        {openMenu === 'color' && (
          <div
            role="dialog"
            aria-label="Color picker"
            style={{ top: menuPos.top, left: menuPos.left }}
            className="animate-popover surface-popover fixed z-40 w-60 rounded-lg border border-[var(--border-strong)] p-3 shadow-xl shadow-black/45"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setColorTab('text')}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    colorTab === 'text'
                      ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  Text
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setColorTab('highlight')}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    colorTab === 'highlight'
                      ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  Highlight
                </button>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onApplyColor(colorTab, null);
                  setOpenMenu(null);
                }}
                aria-label="Clear color"
                title="Clear color"
                className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <X className="h-3 w-3" />
                <span>Clear</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(colorTab === 'text' ? CURATED_TEXT_COLORS : CURATED_HIGHLIGHT_COLORS).map(
                (swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onApplyColor(colorTab, swatch.value);
                      setOpenMenu(null);
                    }}
                    title={swatch.name}
                    aria-label={`${colorTab} color ${swatch.name}`}
                    className="motion-press flex h-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-black/15"
                      style={{ backgroundColor: swatch.value }}
                    />
                  </button>
                )
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5">
              <input
                type="color"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                aria-label="Custom color hex"
                className="h-7 w-8 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-transparent p-0"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onApplyColor(colorTab, customHex);
                  setOpenMenu(null);
                }}
                className="motion-press flex-1 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                Apply {customHex.toUpperCase()}
              </button>
            </div>
          </div>
        )}
      </div>

      {divider}

      {/* Lists & Quotes */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleList('bullet')}
        aria-label="Bulleted list"
        aria-pressed={active.bulletList}
        title="Bulleted list (- item)"
        className={btnClass(active.bulletList)}
      >
        <List className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleList('ordered')}
        aria-label="Numbered list"
        aria-pressed={active.orderedList}
        title="Numbered list (1. item)"
        className={btnClass(active.orderedList)}
      >
        <ListOrdered className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleList('task')}
        aria-label="Task checkbox"
        aria-pressed={active.taskList}
        title="Checkbox / Task list (- [ ] item)"
        className={btnClass(active.taskList)}
      >
        <ListChecks className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleList('quote')}
        aria-label="Blockquote"
        aria-pressed={active.blockquote}
        title="Blockquote (> quote)"
        className={btnClass(active.blockquote)}
      >
        <Quote className="h-3.5 w-3.5" />
      </button>

      {divider}

      {/* Code & Links */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onToggleInline('`', 'code')}
        aria-label="Inline code"
        aria-pressed={active.inlineCode}
        title="Inline code (Ctrl/Cmd + `)"
        className={btnClass(active.inlineCode)}
      >
        <Code2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertCodeBlock}
        aria-label="Code block"
        aria-pressed={active.codeBlock}
        title="Fenced code block (```)"
        className={btnClass(active.codeBlock)}
      >
        <FileCode2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertLink}
        aria-label="Insert web link"
        aria-pressed={active.link}
        title="Insert link (Ctrl/Cmd + K)"
        className={btnClass(active.link)}
      >
        <Link className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertWikiLink}
        aria-label="Insert wiki-link"
        title="Insert [[wiki-link]]"
        className={btnClass(false)}
      >
        <Link2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onInsertRule}
        aria-label="Insert horizontal divider"
        title="Horizontal rule (---)"
        className={btnClass(false)}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
