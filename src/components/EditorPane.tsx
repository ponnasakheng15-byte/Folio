import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import {
  Calendar as CalendarIcon,
  Columns2,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Network,
  PanelLeft,
  PanelRight,
  PenLine,
  Settings,
} from 'lucide-react';
import type { EditorMode, Folder, Note, WikiAutocompleteMatch } from '../types/vault';
import type { LineWidthMode } from '../types/settings';
import { countWords, toggleTaskCheckboxLine } from '../utils/markdown';
import {
  applyInlineColor,
  detectActiveFormats,
  insertCodeBlock,
  insertHorizontalRule,
  insertMarkdownLink,
  setLineHeading,
  toggleInlineFormat,
  toggleLinePrefix,
  type HeadingLevel,
  type ListPrefixKind,
  type TextEditResult,
} from '../utils/formatting';
import {
  applyWikiAutocomplete,
  getWikiAutocompleteAtCursor,
  normalizeTitle,
} from '../utils/vault';
import { FormattingToolbar } from './FormattingToolbar';
import { MarkdownPreview } from './MarkdownPreview';

interface EditorPaneProps {
  note: Note | null;
  notes: Note[];
  folders: Folder[];
  editorMode: EditorMode;
  lineWidthMode: LineWidthMode;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  graphOpen: boolean;
  calendarOpen: boolean;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onToggleGraph: () => void;
  onToggleCalendar: () => void;
  onOpenSettings: () => void;
  onChangeMode: (mode: EditorMode) => void;
  onUpdateTitle: (noteId: string, newTitle: string) => void;
  onUpdateContent: (noteId: string, newContent: string) => void;
  onOpenWikiLink: (title: string) => void;
  onSelectTag: (tag: string) => void;
  onExportCurrent: () => void;
  onCreateNote: () => void;
}

export function EditorPane({
  note,
  notes,
  folders,
  editorMode,
  lineWidthMode,
  leftSidebarOpen,
  rightSidebarOpen,
  graphOpen,
  calendarOpen,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onToggleGraph,
  onToggleCalendar,
  onOpenSettings,
  onChangeMode,
  onUpdateTitle,
  onUpdateContent,
  onOpenWikiLink,
  onSelectTag,
  onExportCurrent,
  onCreateNote,
}: EditorPaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [titleDraft, setTitleDraft] = useState(note?.title ?? '');
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [autocomplete, setAutocomplete] = useState<WikiAutocompleteMatch | null>(null);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);

  // Defer heavy preview parsing & word count so typing stays instantaneous on large notes
  const deferredContent = useDeferredValue(note?.content ?? '');

  useEffect(() => {
    setTitleDraft(note?.title ?? '');
    setAutocomplete(null);
    setSelectedSuggestionIdx(0);
  }, [note?.id, note?.title]);

  const existingTitles = useMemo(
    () => new Set(notes.map((n) => normalizeTitle(n.title))),
    [notes]
  );

  const folderName = useMemo(() => {
    if (!note?.folderId) return null;
    return folders.find((f) => f.id === note.folderId)?.name ?? null;
  }, [folders, note?.folderId]);

  const wordCount = useMemo(() => countWords(deferredContent), [deferredContent]);

  const suggestions = useMemo(() => {
    if (!autocomplete || !note) return [];
    const q = autocomplete.query.trim().toLowerCase();
    const matches = notes
      .filter((n) => n.id !== note.id && (!q || n.title.toLowerCase().includes(q)))
      .sort((a, b) => {
        const aStarts = q && a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = q && b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.title.localeCompare(b.title);
      })
      .slice(0, 8)
      .map((n) => ({ title: n.title, isNew: false }));

    const trimmedQuery = autocomplete.query.trim();
    if (trimmedQuery && !existingTitles.has(normalizeTitle(trimmedQuery))) {
      matches.push({ title: trimmedQuery, isNew: true });
    }
    return matches;
  }, [autocomplete, note, notes, existingTitles]);

  useEffect(() => {
    setSelectedSuggestionIdx(0);
  }, [autocomplete?.query]);

  const activeFormats = useMemo(
    () => detectActiveFormats(note?.content ?? '', selection.start, selection.end),
    [note?.content, selection.start, selection.end]
  );

  const syncAutocomplete = (content: string, start: number, end = start) => {
    setSelection({ start, end });
    const match = getWikiAutocompleteAtCursor(content, start);
    setAutocomplete(match);
  };

  const commitTitle = () => {
    if (!note) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(note.title);
      return;
    }
    if (trimmed !== note.title) {
      onUpdateTitle(note.id, trimmed);
    }
  };

  const insertSuggestion = (targetTitle: string) => {
    if (!note || !autocomplete) return;
    const { content: updated, cursorPosition } = applyWikiAutocomplete(
      note.content,
      autocomplete,
      targetTitle
    );
    onUpdateContent(note.id, updated);
    setAutocomplete(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(cursorPosition, cursorPosition);
      }
    });
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (autocomplete && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedSuggestionIdx((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedSuggestionIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = suggestions[selectedSuggestionIdx] ?? suggestions[0];
        if (chosen) insertSuggestion(chosen.title);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setAutocomplete(null);
        return;
      }
    }

    // Editor-local formatting shortcuts (synced with FormattingToolbar tooltips)
    if (note && (e.metaKey || e.ctrlKey)) {
      const lower = e.key.toLowerCase();
      if (lower === 'b' && !e.shiftKey) {
        e.preventDefault();
        handleToggleInline('**', 'bold text');
        return;
      }
      if (lower === 'i' && !e.shiftKey) {
        e.preventDefault();
        handleToggleInline('*', 'italic text');
        return;
      }
      if (lower === 'x' && e.shiftKey) {
        e.preventDefault();
        handleToggleInline('~~', 'strikethrough');
        return;
      }
      if (lower === 'h' && e.shiftKey) {
        e.preventDefault();
        handleToggleInline('==', 'highlighted text');
        return;
      }
      if (lower === 'k' && !e.shiftKey) {
        e.preventDefault();
        handleInsertLink();
        return;
      }
      if (e.key === '`' && !e.shiftKey) {
        e.preventDefault();
        handleToggleInline('`', 'code');
        return;
      }
    }

    if (e.key === 'Tab' && note) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const updated = `${note.content.slice(0, start)}  ${note.content.slice(end)}`;
      onUpdateContent(note.id, updated);
      requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2);
        syncAutocomplete(updated, start + 2, start + 2);
      });
    }
  };

  const commitEditResult = (result: TextEditResult) => {
    if (!note) return;
    onUpdateContent(note.id, result.content);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.selectionStart, result.selectionEnd);
      syncAutocomplete(result.content, result.selectionStart, result.selectionEnd);
    });
  };

  const getSelectionRange = () => {
    const el = textareaRef.current;
    return {
      start: el ? el.selectionStart : selection.start,
      end: el ? el.selectionEnd : selection.end,
    };
  };

  const handleToggleInline = (marker: string, fallback: string) => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(toggleInlineFormat(note.content, start, end, marker, fallback));
  };

  const handleSetHeading = (level: HeadingLevel) => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(setLineHeading(note.content, start, end, level));
  };

  const handleToggleList = (kind: ListPrefixKind) => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(toggleLinePrefix(note.content, start, end, kind));
  };

  const handleInsertCodeBlock = () => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(insertCodeBlock(note.content, start, end));
  };

  const handleInsertLink = () => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(insertMarkdownLink(note.content, start, end));
  };

  const handleInsertWikiLink = () => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    const updated = `${note.content.slice(0, start)}[[${note.content.slice(start, end)}${note.content.slice(end)}`;
    const nextPos = start + 2;
    commitEditResult({ content: updated, selectionStart: nextPos, selectionEnd: nextPos });
  };

  const handleInsertRule = () => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(insertHorizontalRule(note.content, start, end));
  };

  const handleApplyColor = (kind: 'text' | 'highlight', hexColor: string | null) => {
    if (!note) return;
    const { start, end } = getSelectionRange();
    commitEditResult(applyInlineColor(note.content, start, end, kind, hexColor));
  };

  const handleToggleTask = (lineIndex: number) => {
    if (!note) return;
    const updated = toggleTaskCheckboxLine(note.content, lineIndex);
    onUpdateContent(note.id, updated);
  };

  const handleCursorEvent = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (!note) return;
    const target = e.currentTarget;
    syncAutocomplete(note.content, target.selectionStart, target.selectionEnd);
  };

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-[var(--bg-canvas)] transition-colors duration-300">
      {/* Top Toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-2.5 sm:px-3.5 transition-colors duration-300">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLeftSidebar}
            aria-label={leftSidebarOpen ? 'Collapse file explorer' : 'Expand file explorer'}
            title="Toggle left sidebar (Ctrl/Cmd + \)"
            className={`rounded-md p-1.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              leftSidebarOpen
                ? 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          {note && (
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              {folderName && (
                <>
                  <span className="hidden truncate text-[var(--text-muted)] sm:inline">
                    {folderName}
                  </span>
                  <span aria-hidden="true" className="hidden text-[var(--text-faint)] sm:inline">
                    /
                  </span>
                </>
              )}
              <span className="truncate font-medium text-[var(--text-heading)]">{note.title}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Segmented View Mode Control */}
          <div
            role="group"
            aria-label="Editor view mode"
            className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeMode('write')}
              aria-label="Write mode"
              aria-pressed={(editorMode === 'write' || editorMode === 'split') && !graphOpen}
              title="Write mode"
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                editorMode === 'write' && !graphOpen
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : editorMode === 'split' && !graphOpen
                    ? 'bg-[var(--bg-active)] text-[var(--text-heading)] sm:bg-transparent sm:text-[var(--text-muted)] sm:hover:text-[var(--text-heading)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Write</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('split')}
              aria-label="Split mode"
              aria-pressed={editorMode === 'split' && !graphOpen}
              title="Split side-by-side mode"
              className={`hidden items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors duration-150 sm:flex whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                editorMode === 'split' && !graphOpen
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Split</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('preview')}
              aria-label="Preview mode"
              aria-pressed={editorMode === 'preview' && !graphOpen}
              title="Preview mode"
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                editorMode === 'preview' && !graphOpen
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleCalendar}
            aria-pressed={calendarOpen}
            aria-label="Toggle Calendar View"
            title="Calendar View (Ctrl/Cmd + Shift + C)"
            className={`motion-press flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              calendarOpen
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Calendar</span>
          </button>

          <button
            type="button"
            onClick={onToggleGraph}
            aria-pressed={graphOpen}
            aria-label="Toggle Graph View"
            title="Graph View (Ctrl/Cmd + G)"
            className={`motion-press flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              graphOpen
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Graph</span>
          </button>

          {note && (
            <button
              type="button"
              onClick={onExportCurrent}
              aria-label={`Export "${note.title}" as Markdown`}
              title="Export current note (.md)"
              className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <Download className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            title="Settings (Ctrl/Cmd + ,)"
            className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleRightSidebar}
            aria-label={rightSidebarOpen ? 'Collapse connections panel' : 'Expand connections panel'}
            title="Toggle connections panel"
            className={`rounded-md p-1.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              rightSidebarOpen
                ? 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Content Area */}
      {!note ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <FileText className="mb-3 h-10 w-10 text-[var(--text-faint)]" />
          <h1 className="text-lg font-medium text-[var(--text-heading)]">No note selected</h1>
          <p className="mt-1.5 max-w-sm text-sm text-[var(--text-muted)]">
            Pick a note from the file explorer or create a new Markdown note to start writing.
          </p>
          <button
            type="button"
            onClick={onCreateNote}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] transition-colors duration-150 hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>New Note</span>
          </button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Note Title & Word Count */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-2.5 sm:px-7 transition-colors duration-300">
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                  textareaRef.current?.focus();
                }
              }}
              placeholder="Note title"
              aria-label="Note title"
              className="min-w-0 flex-1 bg-transparent text-lg font-semibold tracking-tight text-[var(--text-heading)] placeholder:text-[var(--text-faint)] focus:outline-none"
            />
            <span className="font-mono text-[11px] text-[var(--text-faint)] tabular-nums whitespace-nowrap">
              {wordCount} {wordCount === 1 ? 'word' : 'words'}
            </span>
          </div>

          {/* Replacement Visual Formatting Toolbar */}
          {editorMode !== 'preview' && (
            <FormattingToolbar
              active={activeFormats}
              onToggleInline={handleToggleInline}
              onSetHeading={handleSetHeading}
              onToggleList={handleToggleList}
              onInsertCodeBlock={handleInsertCodeBlock}
              onInsertLink={handleInsertLink}
              onInsertWikiLink={handleInsertWikiLink}
              onInsertRule={handleInsertRule}
              onApplyColor={handleApplyColor}
            />
          )}

          {/* Editor / Preview Body */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {editorMode !== 'preview' && (
              <div
                key={`write-${editorMode}`}
                className={`animate-pane relative flex min-h-0 flex-col ${
                  editorMode === 'split'
                    ? 'w-full border-r border-[var(--border-subtle)] sm:w-1/2'
                    : 'w-full'
                }`}
              >
                <div className="flex min-h-0 flex-1 justify-center overflow-y-auto bg-[var(--bg-canvas)]">
                  <textarea
                    ref={textareaRef}
                    value={note.content}
                    onChange={(e) => {
                      onUpdateContent(note.id, e.target.value);
                      syncAutocomplete(e.target.value, e.target.selectionStart, e.target.selectionEnd);
                    }}
                    onClick={handleCursorEvent}
                    onKeyUp={(e) => {
                      if (
                        ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)
                      ) {
                        return;
                      }
                      handleCursorEvent(e);
                    }}
                    onKeyDown={handleEditorKeyDown}
                    spellCheck={false}
                    placeholder="Write Markdown here... Type [[ to link a note or # for tags."
                    aria-label="Markdown editor"
                    style={{
                      maxWidth:
                        editorMode === 'write' && lineWidthMode === 'readable'
                          ? 'var(--editor-max-width)'
                          : '100%',
                    }}
                    className="editor-input h-full w-full flex-1 resize-none bg-transparent px-5 py-6 text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none sm:px-7"
                  />
                </div>

                {/* Wiki-link Autocomplete Dropdown */}
                {autocomplete && suggestions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Link to note"
                    className="animate-modal absolute bottom-4 left-5 z-30 w-72 max-w-[calc(100%-2.5rem)] overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-xl shadow-black/35 sm:left-7"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                      <span>Link to note</span>
                      <span className="font-mono">Enter</span>
                    </div>
                    <div className="max-h-56 overflow-y-auto p-1">
                      {suggestions.map((suggestion, idx) => {
                        const active = idx === selectedSuggestionIdx;
                        return (
                          <button
                            key={`${suggestion.title}-${suggestion.isNew ? 'new' : 'existing'}`}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              insertSuggestion(suggestion.title);
                            }}
                            onMouseEnter={() => setSelectedSuggestionIdx(idx)}
                            className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors duration-100 ${
                              active
                                ? 'bg-[var(--accent-soft)] text-[var(--text-heading)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <span className="truncate">{suggestion.title}</span>
                            {suggestion.isNew && (
                              <span className="shrink-0 font-mono text-[11px] text-[var(--accent-text)]">
                                create
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(editorMode === 'preview' || editorMode === 'split') && (
              <div
                key={`preview-${editorMode}`}
                className={`animate-pane min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-5 py-6 sm:px-8 ${
                  editorMode === 'split' ? 'hidden sm:block sm:w-1/2' : 'w-full'
                }`}
              >
                <MarkdownPreview
                  content={deferredContent}
                  existingTitles={existingTitles}
                  onOpenWikiLink={onOpenWikiLink}
                  onSelectTag={onSelectTag}
                  onToggleTask={handleToggleTask}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
