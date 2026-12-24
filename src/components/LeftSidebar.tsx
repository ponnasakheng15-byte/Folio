import { memo, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { SaveStatus } from '../types/settings';
import type { Folder, Note } from '../types/vault';
import { filterNotes } from '../utils/vault';

interface LeftSidebarProps {
  notes: Note[];
  folders: Folder[];
  noteTagsMap: Map<string, string[]>;
  activeNoteId: string | null;
  expandedFolderIds: string[];
  searchQuery: string;
  deferredSearchQuery: string;
  activeTagFilter: string | null;
  saveStatus: SaveStatus;
  onSearchChange: (q: string) => void;
  onClearTagFilter: () => void;
  onSelectNote: (noteId: string) => void;
  onCreateNote: (folderId: string | null) => void;
  onCreateFolder: (name: string, parentId: string | null) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onToggleFolder: (folderId: string) => void;
  onDeleteNoteRequest: (note: Note) => void;
  onDeleteFolderRequest: (folder: Folder) => void;
  onMoveNoteToFolder: (noteId: string, folderId: string | null) => void;
  onExportAll: () => void;
  onOpenSettings: () => void;
  onCloseMobile?: () => void;
}

export const LeftSidebar = memo(function LeftSidebar({
  notes,
  folders,
  noteTagsMap,
  activeNoteId,
  expandedFolderIds,
  searchQuery,
  deferredSearchQuery,
  activeTagFilter,
  saveStatus,
  onSearchChange,
  onClearTagFilter,
  onSelectNote,
  onCreateNote,
  onCreateFolder,
  onRenameFolder,
  onToggleFolder,
  onDeleteNoteRequest,
  onDeleteFolderRequest,
  onMoveNoteToFolder,
  onExportAll,
  onOpenSettings,
  onCloseMobile,
}: LeftSidebarProps) {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dropTargetFolderId, setDropTargetFolderId] = useState<string | 'root' | null>(null);

  const expandedSet = useMemo(() => new Set(expandedFolderIds), [expandedFolderIds]);
  const isFiltering = Boolean(deferredSearchQuery.trim() || activeTagFilter);

  const filteredNotes = useMemo(
    () => filterNotes(notes, deferredSearchQuery, activeTagFilter, noteTagsMap),
    [notes, deferredSearchQuery, activeTagFilter, noteTagsMap]
  );

  const sortedFolders = useMemo(
    () => [...folders].sort((a, b) => a.name.localeCompare(b.name)),
    [folders]
  );

  const notesByFolder = useMemo(() => {
    const map = new Map<string | null, Note[]>();
    for (const note of [...notes].sort((a, b) => a.title.localeCompare(b.title))) {
      const key = note.folderId ?? null;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(note);
    }
    return map;
  }, [notes]);

  const handleCreateFolderSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed, null);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const handleRenameFolderSubmit = (e: FormEvent, folderId: string) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameFolder(folderId, trimmed);
    }
    setRenamingFolderId(null);
    setRenameDraft('');
  };

  const renderNoteRow = (note: Note, nested = false) => {
    const isActive = note.id === activeNoteId;
    return (
      <div
        key={note.id}
        draggable={!isFiltering}
        onDragStart={(e) => {
          setDraggedNoteId(note.id);
          e.dataTransfer.setData('text/plain', note.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggedNoteId(null);
          setDropTargetFolderId(null);
        }}
        className={`group flex items-center gap-1 rounded-md pr-1 transition-colors duration-150 ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
        }`}
        style={{ paddingLeft: nested ? '1.65rem' : '0.5rem' }}
      >
        <button
          type="button"
          onClick={() => {
            onSelectNote(note.id);
            onCloseMobile?.();
          }}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <FileText
            className={`h-3.5 w-3.5 shrink-0 transition-colors duration-150 ${
              isActive
                ? 'text-[var(--accent-text)]'
                : 'text-[var(--text-faint)] group-hover:text-[var(--text-muted)]'
            }`}
          />
          <span className="truncate">{note.title || 'Untitled'}</span>
        </button>
        <button
          type="button"
          onClick={() => onDeleteNoteRequest(note)}
          aria-label={`Delete note "${note.title}"`}
          title={`Delete "${note.title}"`}
          className="rounded p-1 text-[var(--text-faint)] opacity-0 transition-opacity duration-150 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--accent)] group-hover:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  const renderFolder = (folder: Folder) => {
    const isExpanded = expandedSet.has(folder.id);
    const folderNotes = notesByFolder.get(folder.id) ?? [];
    const isRenaming = renamingFolderId === folder.id;
    const isDropTarget = dropTargetFolderId === folder.id;

    return (
      <div
        key={folder.id}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDropTargetFolderId(folder.id);
        }}
        onDragLeave={() => {
          if (dropTargetFolderId === folder.id) setDropTargetFolderId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const noteId = draggedNoteId || e.dataTransfer.getData('text/plain');
          if (noteId) onMoveNoteToFolder(noteId, folder.id);
          setDropTargetFolderId(null);
          setDraggedNoteId(null);
        }}
        className={`rounded-md transition-colors duration-150 ${
          isDropTarget ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]' : ''
        }`}
      >
        <div className="group flex items-center gap-0.5 rounded-md pr-1 transition-colors duration-150 hover:bg-[var(--bg-hover)]">
          <button
            type="button"
            onClick={() => onToggleFolder(folder.id)}
            aria-expanded={isExpanded}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
            )}
            {isExpanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent-muted)]" />
            ) : (
              <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            )}
            {isRenaming ? (
              <form
                onSubmit={(e) => handleRenameFolderSubmit(e, folder.id)}
                onClick={(e) => e.stopPropagation()}
                className="min-w-0 flex-1"
              >
                <input
                  autoFocus
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => setRenamingFolderId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setRenamingFolderId(null);
                    }
                  }}
                  aria-label="Rename folder"
                  className="w-full rounded border border-[var(--accent)] bg-[var(--bg-input)] px-1.5 py-0.5 text-[13px] text-[var(--text-heading)] focus:outline-none"
                />
              </form>
            ) : (
              <>
                <span className="truncate">{folder.name}</span>
                <span className="ml-auto pl-1 font-mono text-[11px] font-normal text-[var(--text-faint)] tabular-nums">
                  {folderNotes.length}
                </span>
              </>
            )}
          </button>

          {!isRenaming && (
            <div className="flex items-center opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
              <button
                type="button"
                onClick={() => onCreateNote(folder.id)}
                aria-label={`New note in "${folder.name}"`}
                title={`New note in ${folder.name}`}
                className="rounded p-1 text-[var(--text-faint)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRenamingFolderId(folder.id);
                  setRenameDraft(folder.name);
                }}
                aria-label={`Rename folder "${folder.name}"`}
                title={`Rename ${folder.name}`}
                className="rounded p-1 text-[var(--text-faint)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteFolderRequest(folder)}
                aria-label={`Delete folder "${folder.name}"`}
                title={`Delete ${folder.name}`}
                className="rounded p-1 text-[var(--text-faint)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {isExpanded && (
          <div className="animate-pane mt-0.5 space-y-0.5">
            {folderNotes.length > 0 ? (
              folderNotes.map((n) => renderNoteRow(n, true))
            ) : (
              <p className="py-1 pl-8 text-xs text-[var(--text-faint)]">Empty folder</p>
            )}
          </div>
        )}
      </div>
    );
  };

  const rootNotes = notesByFolder.get(null) ?? [];

  return (
    <aside
      aria-label="Vault file explorer"
      className="flex h-full w-full flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-colors duration-180"
    >
      {/* Top Vault Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5 shrink-0 text-[var(--accent-text)]"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 2 4.5 7.5 7 18l5 4 5-4 2.5-10.5L12 2z" />
            <path d="M12 2v20" />
            <path d="M4.5 7.5 12 12l7.5-4.5" />
          </svg>
          <span className="truncate text-[15px] font-semibold tracking-tight text-[var(--text-heading)]">
            Folio
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close explorer"
              className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary action buttons & Search */}
      <div className="space-y-2.5 border-b border-[var(--border-subtle)] p-3">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-faint)]"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search notes..."
            aria-label="Search notes by title or content"
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pr-8 pl-8 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] transition-colors duration-150 focus:border-[var(--accent)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[var(--text-faint)] hover:text-[var(--text-heading)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCreateNote(null)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] transition-colors duration-150 hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>New Note</span>
          </button>
          <button
            type="button"
            onClick={() => setCreatingFolder(true)}
            className="flex items-center justify-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>New Folder</span>
          </button>
        </div>

        {activeTagFilter && (
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--accent-text)]">
            <span className="truncate">Filtered by #{activeTagFilter}</span>
            <button
              type="button"
              onClick={onClearTagFilter}
              className="ml-2 shrink-0 text-[var(--text-muted)] hover:text-[var(--text-heading)] whitespace-nowrap"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Inline New Folder form */}
      {creatingFolder && (
        <form
          onSubmit={handleCreateFolderSubmit}
          className="animate-pane flex items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
        >
          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-muted)]" />
          <input
            autoFocus
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name..."
            aria-label="New folder name"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCreatingFolder(false);
                setNewFolderName('');
              }
            }}
            className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-heading)] placeholder:text-[var(--text-faint)] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded bg-[var(--accent)] px-2 py-1 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            Add
          </button>
        </form>
      )}

      {/* Note / Folder Tree */}
      <nav aria-label="Notes and folders" className="flex-1 overflow-y-auto px-2 py-2.5">
        <div className="mb-1.5 flex items-center justify-between px-2 text-xs text-[var(--text-muted)]">
          <span>{isFiltering ? 'Search results' : 'Files'}</span>
          <span className="font-mono text-[11px] tabular-nums">
            {isFiltering ? filteredNotes.length : notes.length}
          </span>
        </div>

        {isFiltering ? (
          filteredNotes.length > 0 ? (
            <div className="space-y-0.5">
              {filteredNotes.map((note) => renderNoteRow(note, false))}
            </div>
          ) : (
            <div className="px-3 py-8 text-center">
              <p className="text-xs text-[var(--text-muted)]">No matching notes found.</p>
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onClearTagFilter();
                }}
                className="mt-2.5 text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Clear filters
              </button>
            </div>
          )
        ) : (
          <div className="space-y-1">
            {sortedFolders.map((folder) => renderFolder(folder))}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDropTargetFolderId('root');
              }}
              onDragLeave={() => {
                if (dropTargetFolderId === 'root') setDropTargetFolderId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const noteId = draggedNoteId || e.dataTransfer.getData('text/plain');
                if (noteId) onMoveNoteToFolder(noteId, null);
                setDropTargetFolderId(null);
                setDraggedNoteId(null);
              }}
              className={`space-y-0.5 rounded-md pt-0.5 ${
                dropTargetFolderId === 'root' ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]' : ''
              }`}
            >
              {rootNotes.map((note) => renderNoteRow(note, false))}
            </div>

            {notes.length === 0 && folders.length === 0 && (
              <div className="px-3 py-8 text-center">
                <p className="text-xs text-[var(--text-muted)]">Your vault is empty.</p>
                <button
                  type="button"
                  onClick={() => onCreateNote(null)}
                  className="mt-2.5 text-xs font-medium text-[var(--accent-text)] hover:underline"
                >
                  Create your first note
                </button>
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Bottom Vault Bar: Export, Settings, Debounced Save Status */}
      <div className="shrink-0 space-y-1.5 border-t border-[var(--border-subtle)] p-2.5">
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={onExportAll}
            className="flex flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-xs text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>Export all (.md)</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            title="Settings (Ctrl/Cmd + ,)"
            className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center justify-between px-2 text-[11px] text-[var(--text-faint)] tabular-nums">
          <span>
            {notes.length} {notes.length === 1 ? 'note' : 'notes'} · {folders.length}{' '}
            {folders.length === 1 ? 'folder' : 'folders'}
          </span>
          <span
            aria-live="polite"
            className="inline-flex items-center gap-1 text-[var(--text-muted)]"
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[var(--accent-text)]" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="h-3 w-3 text-[var(--accent-text)]" />
                <span>Saved</span>
              </>
            )}
          </span>
        </div>
      </div>
    </aside>
  );
});
