import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import {
  Bold,
  Code2,
  Columns2,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Italic,
  Link2,
  ListChecks,
  Network,
  PanelLeft,
  PanelRight,
  PenLine,
} from 'lucide-react';
import type { EditorMode, Folder, Note, WikiAutocompleteMatch } from '../types/vault';
import { countWords, toggleTaskCheckboxLine } from '../utils/markdown';
import {
  applyWikiAutocomplete,
  getWikiAutocompleteAtCursor,
  normalizeTitle,
} from '../utils/vault';
import { MarkdownPreview } from './MarkdownPreview';

interface EditorPaneProps {
  note: Note | null;
  notes: Note[];
  folders: Folder[];
  editorMode: EditorMode;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  graphOpen: boolean;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onToggleGraph: () => void;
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
  leftSidebarOpen,
  rightSidebarOpen,
  graphOpen,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onToggleGraph,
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
  const [cursorIndex, setCursorIndex] = useState(0);
  const [autocomplete, setAutocomplete] = useState<WikiAutocompleteMatch | null>(null);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);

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

  const wordCount = useMemo(() => (note ? countWords(note.content) : 0), [note]);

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

  const syncAutocomplete = (content: string, pos: number) => {
    setCursorIndex(pos);
    const match = getWikiAutocompleteAtCursor(content, pos);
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

    // Indent with Tab inside editor
    if (e.key === 'Tab' && note) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const updated = `${note.content.slice(0, start)}  ${note.content.slice(end)}`;
      onUpdateContent(note.id, updated);
      requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2);
      });
    }
  };

  const applyWrapSnippet = (before: string, after: string, fallback: string) => {
    if (!note) return;
    const el = textareaRef.current;
    const start = el ? el.selectionStart : cursorIndex;
    const end = el ? el.selectionEnd : cursorIndex;
    const selected = note.content.slice(start, end);
    const inner = selected || fallback;
    const updated = `${note.content.slice(0, start)}${before}${inner}${after}${note.content.slice(end)}`;
    onUpdateContent(note.id, updated);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      const selStart = start + before.length;
      const selEnd = selStart + inner.length;
      textareaRef.current.setSelectionRange(selStart, selEnd);
      syncAutocomplete(updated, selEnd);
    });
  };

  const handleToggleTask = (lineIndex: number) => {
    if (!note) return;
    const updated = toggleTaskCheckboxLine(note.content, lineIndex);
    onUpdateContent(note.id, updated);
  };

  const handleCursorEvent = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (!note) return;
    const target = e.currentTarget;
    syncAutocomplete(note.content, target.selectionStart);
  };

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-[#1e1e1e]">
      {/* Top Toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#2d2d2d] bg-[#1b1b1e] px-2.5 sm:px-3.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLeftSidebar}
            aria-label={leftSidebarOpen ? 'Collapse file explorer' : 'Expand file explorer'}
            title="Toggle left sidebar (Ctrl/Cmd + \)"
            className={`rounded-md p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-[#7c3aed] ${
              leftSidebarOpen
                ? 'text-[#dcddde] hover:bg-[#27272b]'
                : 'text-[#8f9299] hover:bg-[#27272b] hover:text-[#dcddde]'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          {note && (
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              {folderName && (
                <>
                  <span className="hidden truncate text-[#7f828d] sm:inline">{folderName}</span>
                  <span aria-hidden="true" className="hidden text-[#555863] sm:inline">
                    /
                  </span>
                </>
              )}
              <span className="truncate font-medium text-[#e5e7eb]">{note.title}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Segmented View Mode Control */}
          <div
            role="group"
            aria-label="Editor view mode"
            className="flex items-center rounded-md border border-[#2d2d2d] bg-[#141416] p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeMode('write')}
              aria-label="Write mode"
              aria-pressed={(editorMode === 'write' || editorMode === 'split') && !graphOpen}
              title="Write mode"
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#7c3aed] ${
                editorMode === 'write' && !graphOpen
                  ? 'bg-[#2a2736] text-[#f3f2f8]'
                  : editorMode === 'split' && !graphOpen
                    ? 'bg-[#2a2736] text-[#f3f2f8] sm:bg-transparent sm:text-[#92959f] sm:hover:text-[#dcddde]'
                    : 'text-[#92959f] hover:text-[#dcddde]'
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
              className={`hidden items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors sm:flex whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#7c3aed] ${
                editorMode === 'split' && !graphOpen
                  ? 'bg-[#2a2736] text-[#f3f2f8]'
                  : 'text-[#92959f] hover:text-[#dcddde]'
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
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#7c3aed] ${
                editorMode === 'preview' && !graphOpen
                  ? 'bg-[#2a2736] text-[#f3f2f8]'
                  : 'text-[#92959f] hover:text-[#dcddde]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleGraph}
            aria-pressed={graphOpen}
            aria-label="Toggle Graph View"
            title="Graph View (Ctrl/Cmd + G)"
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#7c3aed] ${
              graphOpen
                ? 'border-[#7c3aed] bg-[#7c3aed] text-white'
                : 'border-[#2d2d2d] bg-[#222226] text-[#c8cad1] hover:bg-[#2b2b31] hover:text-[#f3f4f6]'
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
              className="rounded-md p-1.5 text-[#9fa2ab] transition-colors hover:bg-[#27272b] hover:text-[#f3f4f6] focus-visible:outline-2 focus-visible:outline-[#7c3aed]"
            >
              <Download className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleRightSidebar}
            aria-label={rightSidebarOpen ? 'Collapse connections panel' : 'Expand connections panel'}
            title="Toggle connections panel"
            className={`rounded-md p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-[#7c3aed] ${
              rightSidebarOpen
                ? 'text-[#dcddde] hover:bg-[#27272b]'
                : 'text-[#8f9299] hover:bg-[#27272b] hover:text-[#dcddde]'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Content Area */}
      {!note ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <FileText className="mb-3 h-10 w-10 text-[#454751]" />
          <h1 className="text-lg font-medium text-[#dcddde]">No note selected</h1>
          <p className="mt-1.5 max-w-sm text-sm text-[#8f9299]">
            Pick a note from the file explorer or create a new Markdown note to start writing.
          </p>
          <button
            type="button"
            onClick={onCreateNote}
            className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#7c3aed] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#6d28d9] focus-visible:outline-2 focus-visible:outline-[#a78bfa]"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>New Note</span>
          </button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Note Title & Quiet Formatting Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#252528] bg-[#1e1e1e] px-5 py-2.5 sm:px-7">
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
              className="min-w-0 flex-1 bg-transparent text-lg font-semibold tracking-tight text-[#f3f4f6] placeholder:text-[#5c5f68] focus:outline-none"
            />

            <div className="flex items-center gap-3">
              {editorMode !== 'preview' && (
                <div className="hidden items-center gap-0.5 md:flex">
                  <button
                    type="button"
                    onClick={() => applyWrapSnippet('**', '**', 'bold text')}
                    aria-label="Insert bold formatting"
                    title="Bold"
                    className="rounded p-1.5 text-[#8f9299] hover:bg-[#2a2a30] hover:text-[#e5e7eb]"
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyWrapSnippet('*', '*', 'italic text')}
                    aria-label="Insert italic formatting"
                    title="Italic"
                    className="rounded p-1.5 text-[#8f9299] hover:bg-[#2a2a30] hover:text-[#e5e7eb]"
                  >
                    <Italic className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyWrapSnippet('`', '`', 'code')}
                    aria-label="Insert inline code"
                    title="Inline code"
                    className="rounded p-1.5 text-[#8f9299] hover:bg-[#2a2a30] hover:text-[#e5e7eb]"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyWrapSnippet('- [ ] ', '', 'Task item')}
                    aria-label="Insert task checkbox"
                    title="Task checkbox"
                    className="rounded p-1.5 text-[#8f9299] hover:bg-[#2a2a30] hover:text-[#e5e7eb]"
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyWrapSnippet('[[', '', '')}
                    aria-label="Insert wiki-link"
                    title="Insert [[wiki-link]]"
                    className="rounded p-1.5 text-[#8f9299] hover:bg-[#2a2a30] hover:text-[#a78bfa]"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <span className="font-mono text-[11px] text-[#787b86] tabular-nums whitespace-nowrap">
                {wordCount} {wordCount === 1 ? 'word' : 'words'}
              </span>
            </div>
          </div>

          {/* Editor / Preview Body */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {editorMode !== 'preview' && (
              <div
                className={`relative flex min-h-0 flex-col ${
                  editorMode === 'split' ? 'w-full border-r border-[#2d2d2d] sm:w-1/2' : 'w-full'
                }`}
              >
                <textarea
                  ref={textareaRef}
                  value={note.content}
                  onChange={(e) => {
                    onUpdateContent(note.id, e.target.value);
                    syncAutocomplete(e.target.value, e.target.selectionStart);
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
                  className="h-full w-full flex-1 resize-none overflow-y-auto bg-[#1e1e1e] px-5 py-6 font-mono text-[13.5px] leading-[1.75] text-[#dcddde] placeholder:text-[#636670] focus:outline-none sm:px-7"
                />

                {/* Wiki-link Autocomplete Dropdown */}
                {autocomplete && suggestions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Link to note"
                    className="absolute bottom-4 left-5 z-30 w-72 max-w-[calc(100%-2.5rem)] overflow-hidden rounded-lg border border-[#3a3a42] bg-[#232328] shadow-xl shadow-black/45 sm:left-7"
                  >
                    <div className="flex items-center justify-between border-b border-[#2f2f36] px-3 py-1.5 text-[11px] text-[#8f9299]">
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
                            className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                              active
                                ? 'bg-[#7c3aed]/25 text-[#f3f2f8]'
                                : 'text-[#c8cad1] hover:bg-[#2c2c33]'
                            }`}
                          >
                            <span className="truncate">{suggestion.title}</span>
                            {suggestion.isNew && (
                              <span className="shrink-0 font-mono text-[11px] text-[#a78bfa]">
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
                className={`min-h-0 flex-1 overflow-y-auto bg-[#1e1e1e] px-5 py-6 sm:px-8 ${
                  editorMode === 'split' ? 'hidden sm:block sm:w-1/2' : 'w-full'
                }`}
              >
                <MarkdownPreview
                  content={note.content}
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
