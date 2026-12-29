import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  ChevronRight,
  Clipboard,
  ClipboardType,
  Code2,
  Copy,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  MousePointer2,
  Palette,
  Pilcrow,
  Quote,
  Scissors,
  Search,
  Strikethrough,
  Table2,
  Type,
  Underline,
  X,
} from 'lucide-react';
import {
  CURATED_HIGHLIGHT_COLORS,
  CURATED_TEXT_COLORS,
  type HeadingLevel,
  type ListPrefixKind,
} from '../utils/formatting';

export type ContextSubmenuId = 'format' | 'paragraph' | 'insert' | null;

export interface EditorContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  selectedText: string;
  onClose: () => void;
  onInsertLink: () => void;
  onInsertWikiLink: () => void;
  onSelectAll: () => void;
  onSearchNotes: (query: string) => void;
  onToggleInline: (marker: string, fallback: string) => void;
  onToggleUnderline: () => void;
  onApplyColor: (kind: 'text' | 'highlight', hexColor: string | null) => void;
  onSetHeading: (level: HeadingLevel) => void;
  onToggleList: (kind: ListPrefixKind) => void;
  onInsertCodeBlock: () => void;
  onInsertTable: () => void;
  onInsertRule: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onPastePlain: () => void;
}

interface MenuItemProps {
  icon: ReactNode;
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
}

function MenuItem({ icon, label, shortcut, onClick, disabled = false }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onClick();
      }}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] outline-none transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[var(--text-secondary)]"
    >
      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-[var(--text-muted)]">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {shortcut && (
        <span className="shrink-0 pl-3 font-mono text-[10px] text-[var(--text-faint)]">
          {shortcut}
        </span>
      )}
    </button>
  );
}

export function EditorContextMenu({
  open,
  x,
  y,
  selectedText,
  onClose,
  onInsertLink,
  onInsertWikiLink,
  onSelectAll,
  onSearchNotes,
  onToggleInline,
  onToggleUnderline,
  onApplyColor,
  onSetHeading,
  onToggleList,
  onInsertCodeBlock,
  onInsertTable,
  onInsertRule,
  onCut,
  onCopy,
  onPaste,
  onPastePlain,
}: EditorContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeSubTimerRef = useRef<number | null>(null);

  const [pos, setPos] = useState<{ top: number; left: number }>({ top: y, left: x });
  const [activeSubmenu, setActiveSubmenu] = useState<ContextSubmenuId>(null);
  const [submenuPos, setSubmenuPos] = useState<{ top: number; left: number }>({ top: y, left: x });
  const [showColorRow, setShowColorRow] = useState(false);

  const clearSubCloseTimer = () => {
    if (closeSubTimerRef.current !== null) {
      window.clearTimeout(closeSubTimerRef.current);
      closeSubTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      clearSubCloseTimer();
      setActiveSubmenu(null);
      setShowColorRow(false);
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = menuRef.current;
    const width = el?.offsetWidth || 278;
    const height = el?.offsetHeight || 390;
    const pad = 8;

    let left = x;
    if (left + width > window.innerWidth - pad) {
      left = Math.max(pad, x - width);
    }
    let top = y;
    if (top + height > window.innerHeight - pad) {
      top = Math.max(pad, y - height);
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));
    top = Math.max(pad, Math.min(top, window.innerHeight - height - pad));

    setPos({ top, left });
  }, [open, x, y]);

  useLayoutEffect(() => {
    if (!open || !activeSubmenu) return;
    const triggerEl = rowRefs.current[activeSubmenu];
    const menuEl = menuRef.current;
    const subEl = submenuRef.current;
    if (!triggerEl || !menuEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const menuRect = menuEl.getBoundingClientRect();
    const subWidth = subEl?.offsetWidth || (activeSubmenu === 'format' ? 248 : 228);
    const subHeight = subEl?.offsetHeight || 260;
    const pad = 8;

    // Prefer opening to the right; flip to the left near viewport edge
    let left = menuRect.right - 2;
    if (left + subWidth > window.innerWidth - pad) {
      left = Math.max(pad, menuRect.left - subWidth + 2);
    }

    // Align top with hovered row; flip/clamp upward if near bottom edge
    let top = triggerRect.top - 6;
    if (top + subHeight > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - subHeight - pad);
    }

    setSubmenuPos({ top, left });
  }, [open, activeSubmenu, showColorRow]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (submenuRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onViewportChange = () => onClose();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  const trimmedSelection = selectedText.trim().replace(/\s+/g, ' ');
  const hasSelection = trimmedSelection.length > 0;
  const searchLabel = hasSelection
    ? `Search for "${trimmedSelection.length > 20 ? `${trimmedSelection.slice(0, 20)}…` : trimmedSelection}"`
    : 'Search notes...';

  const runAction = (fn: () => void) => {
    onClose();
    fn();
  };

  const openSubmenu = (id: ContextSubmenuId) => {
    clearSubCloseTimer();
    setActiveSubmenu(id);
    if (id !== 'format') setShowColorRow(false);
  };

  const scheduleCloseSubmenu = () => {
    clearSubCloseTimer();
    closeSubTimerRef.current = window.setTimeout(() => {
      setActiveSubmenu(null);
      setShowColorRow(false);
    }, 120);
  };

  const renderSubmenuTrigger = (id: Exclude<ContextSubmenuId, null>, icon: ReactNode, label: string) => {
    const isActive = activeSubmenu === id;
    return (
      <button
        ref={(el) => {
          rowRefs.current[id] = el;
        }}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={isActive}
        onMouseDown={(e) => e.preventDefault()}
        onMouseEnter={() => openSubmenu(id)}
        onMouseLeave={scheduleCloseSubmenu}
        onClick={(e) => {
          e.stopPropagation();
          openSubmenu(isActive ? null : id);
        }}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs outline-none transition-colors focus:outline-none ${
          isActive
            ? 'bg-[var(--bg-hover)] text-[var(--text-heading)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
        }`}
      >
        <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-[var(--text-muted)]">
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
      </button>
    );
  };

  return createPortal(
    <>
      <div
        ref={menuRef}
        role="menu"
        aria-label="Editor context menu"
        data-testid="editor-context-menu"
        onContextMenu={(e) => e.preventDefault()}
        style={{ top: pos.top, left: pos.left }}
        className="animate-popover surface-popover fixed z-[9999] w-[278px] select-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-2xl shadow-black/45"
      >
        {/* Links */}
        <MenuItem
          icon={<Link className="h-3.5 w-3.5" />}
          label="Insert Link"
          shortcut="Ctrl+K"
          onClick={() => runAction(onInsertLink)}
        />
        <MenuItem
          icon={<Link2 className="h-3.5 w-3.5" />}
          label="Insert Vault Note"
          onClick={() => runAction(onInsertWikiLink)}
        />

        <div className="my-1 border-t border-[var(--border-subtle)]" />

        {/* Selection & Search */}
        <MenuItem
          icon={<MousePointer2 className="h-3.5 w-3.5" />}
          label="Select All"
          shortcut="Ctrl+A"
          onClick={() => runAction(onSelectAll)}
        />
        <MenuItem
          icon={<Search className="h-3.5 w-3.5" />}
          label={searchLabel}
          onClick={() => runAction(() => onSearchNotes(trimmedSelection))}
        />

        <div className="my-1 border-t border-[var(--border-subtle)]" />

        {/* Submenus */}
        {renderSubmenuTrigger('format', <Type className="h-3.5 w-3.5" />, 'Format')}
        {renderSubmenuTrigger('paragraph', <Pilcrow className="h-3.5 w-3.5" />, 'Paragraph')}
        {renderSubmenuTrigger('insert', <FileCode2 className="h-3.5 w-3.5" />, 'Insert')}

        <div className="my-1 border-t border-[var(--border-subtle)]" />

        {/* Clipboard */}
        <MenuItem
          icon={<Scissors className="h-3.5 w-3.5" />}
          label="Cut"
          shortcut="Ctrl+X"
          disabled={!hasSelection}
          onClick={() => runAction(onCut)}
        />
        <MenuItem
          icon={<Copy className="h-3.5 w-3.5" />}
          label="Copy"
          shortcut="Ctrl+C"
          disabled={!hasSelection}
          onClick={() => runAction(onCopy)}
        />
        <MenuItem
          icon={<Clipboard className="h-3.5 w-3.5" />}
          label="Paste"
          shortcut="Ctrl+V"
          onClick={() => runAction(onPaste)}
        />
        <MenuItem
          icon={<ClipboardType className="h-3.5 w-3.5" />}
          label="Paste as Plain Text"
          shortcut="Ctrl+Shift+V"
          onClick={() => runAction(onPastePlain)}
        />
      </div>

      {activeSubmenu && (
        <div
          ref={submenuRef}
          role="menu"
          aria-label={`${activeSubmenu} submenu`}
          data-testid={`editor-context-submenu-${activeSubmenu}`}
          onMouseEnter={clearSubCloseTimer}
          onMouseLeave={scheduleCloseSubmenu}
          onContextMenu={(e) => e.preventDefault()}
          style={{ top: submenuPos.top, left: submenuPos.left }}
          className={`animate-popover surface-popover fixed z-[10000] select-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-2xl shadow-black/45 ${
            activeSubmenu === 'format' ? 'w-[248px]' : 'w-[228px]'
          }`}
        >
          {activeSubmenu === 'format' && (
            <>
              <MenuItem
                icon={<Bold className="h-3.5 w-3.5" />}
                label="Bold"
                shortcut="Ctrl+B"
                onClick={() => runAction(() => onToggleInline('**', 'bold text'))}
              />
              <MenuItem
                icon={<Italic className="h-3.5 w-3.5" />}
                label="Italic"
                shortcut="Ctrl+I"
                onClick={() => runAction(() => onToggleInline('*', 'italic text'))}
              />
              <MenuItem
                icon={<Underline className="h-3.5 w-3.5" />}
                label="Underline"
                shortcut="Ctrl+U"
                onClick={() => runAction(onToggleUnderline)}
              />
              <MenuItem
                icon={<Strikethrough className="h-3.5 w-3.5" />}
                label="Strikethrough"
                onClick={() => runAction(() => onToggleInline('~~', 'strikethrough'))}
              />
              <MenuItem
                icon={<Highlighter className="h-3.5 w-3.5" />}
                label="Highlight"
                onClick={() => runAction(() => onToggleInline('==', 'highlighted text'))}
              />
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowColorRow((prev) => !prev);
                }}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs outline-none transition-colors focus:outline-none ${
                  showColorRow
                    ? 'bg-[var(--bg-hover)] text-[var(--text-heading)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                }`}
              >
                <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-[var(--text-muted)]">
                  <Palette className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate">Text Color</span>
                <ChevronRight
                  className={`h-3 w-3 shrink-0 text-[var(--text-faint)] transition-transform ${
                    showColorRow ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {showColorRow && (
                <div className="mx-1 my-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <span>Text</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => runAction(() => onApplyColor('text', null))}
                      className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-normal normal-case text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                    >
                      <X className="h-2.5 w-2.5" />
                      Clear
                    </button>
                  </div>
                  <div className="mb-2 grid grid-cols-8 gap-1">
                    {CURATED_TEXT_COLORS.map((swatch) => (
                      <button
                        key={swatch.value}
                        type="button"
                        title={swatch.name}
                        aria-label={`Text color ${swatch.name}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => runAction(() => onApplyColor('text', swatch.value))}
                        style={{ backgroundColor: swatch.value }}
                        className="h-4 w-4 rounded-full border border-black/25 transition-transform hover:scale-110"
                      />
                    ))}
                  </div>
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <span>Highlight</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => runAction(() => onApplyColor('highlight', null))}
                      className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-normal normal-case text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                    >
                      <X className="h-2.5 w-2.5" />
                      Clear
                    </button>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {CURATED_HIGHLIGHT_COLORS.map((swatch) => (
                      <button
                        key={swatch.value}
                        type="button"
                        title={swatch.name}
                        aria-label={`Highlight ${swatch.name}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => runAction(() => onApplyColor('highlight', swatch.value))}
                        style={{ backgroundColor: swatch.value }}
                        className="h-4 w-full rounded border border-black/20 transition-transform hover:scale-105"
                      />
                    ))}
                  </div>
                </div>
              )}
              <MenuItem
                icon={<Code2 className="h-3.5 w-3.5" />}
                label="Inline Code"
                shortcut="Ctrl+`"
                onClick={() => runAction(() => onToggleInline('`', 'code'))}
              />
            </>
          )}

          {activeSubmenu === 'paragraph' && (
            <>
              <MenuItem
                icon={<Pilcrow className="h-3.5 w-3.5" />}
                label="Normal Text"
                onClick={() => runAction(() => onSetHeading(0))}
              />
              <MenuItem
                icon={<Heading1 className="h-3.5 w-3.5" />}
                label="Heading 1"
                onClick={() => runAction(() => onSetHeading(1))}
              />
              <MenuItem
                icon={<Heading2 className="h-3.5 w-3.5" />}
                label="Heading 2"
                onClick={() => runAction(() => onSetHeading(2))}
              />
              <MenuItem
                icon={<Heading3 className="h-3.5 w-3.5" />}
                label="Heading 3"
                onClick={() => runAction(() => onSetHeading(3))}
              />
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <MenuItem
                icon={<List className="h-3.5 w-3.5" />}
                label="Bullet List"
                onClick={() => runAction(() => onToggleList('bullet'))}
              />
              <MenuItem
                icon={<ListOrdered className="h-3.5 w-3.5" />}
                label="Numbered List"
                onClick={() => runAction(() => onToggleList('ordered'))}
              />
              <MenuItem
                icon={<ListChecks className="h-3.5 w-3.5" />}
                label="Checklist / Task List"
                onClick={() => runAction(() => onToggleList('task'))}
              />
              <MenuItem
                icon={<Quote className="h-3.5 w-3.5" />}
                label="Blockquote"
                onClick={() => runAction(() => onToggleList('quote'))}
              />
            </>
          )}

          {activeSubmenu === 'insert' && (
            <>
              <MenuItem
                icon={<FileCode2 className="h-3.5 w-3.5" />}
                label="Code Block"
                onClick={() => runAction(onInsertCodeBlock)}
              />
              <MenuItem
                icon={<Table2 className="h-3.5 w-3.5" />}
                label="Table"
                onClick={() => runAction(onInsertTable)}
              />
              <MenuItem
                icon={<Minus className="h-3.5 w-3.5" />}
                label="Horizontal Divider"
                onClick={() => runAction(onInsertRule)}
              />
              <MenuItem
                icon={<Link2 className="h-3.5 w-3.5" />}
                label="Vault Note"
                onClick={() => runAction(onInsertWikiLink)}
              />
            </>
          )}
        </div>
      )}
    </>,
    document.body
  );
}
