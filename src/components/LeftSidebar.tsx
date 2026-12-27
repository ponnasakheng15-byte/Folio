import { memo, useMemo, useState, type FormEvent, type RefObject } from 'react';
import {
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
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
import type { Folder, Note, VaultFile } from '../types/vault';
import { getFileBadgeLabel } from '../utils/fileStore';
import { filterNotes } from '../utils/vault';
import { canMoveFolder, getFolderChildren, getSubtreeFolderIds } from '../utils/folderTree';

interface LeftSidebarProps {
  notes: Note[];
  files?: VaultFile[];
  folders: Folder[];
  noteTagsMap: Map<string, string[]>;
  activeNoteId: string | null;
  activeFileId?: string | null;
  activeFolderId?: string | null;
  expandedFolderIds: string[];
  searchQuery: string;
  deferredSearchQuery: string;
  activeTagFilter: string | null;
  saveStatus: SaveStatus;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onSearchChange: (q: string) => void;
  onClearTagFilter: () => void;
  onSelectNote: (noteId: string, openInNewTab?: boolean) => void;
  onSelectFile?: (fileId: string, openInNewTab?: boolean) => void;
  onCreateNote: (folderId: string | null) => void;
  onCreateFolder: (name: string, parentId: string | null) => void;
  onMoveFolder?: (folderId: string, targetParentId: string | null) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onToggleFolder: (folderId: string) => void;
  onCollapseAllFolders: () => void;
  onExpandAllFolders?: () => void;
  onDeleteNoteRequest: (note: Note) => void;
  onDeleteFileRequest?: (file: VaultFile) => void;
  onDeleteFolderRequest: (folder: Folder) => void;
  onMoveNoteToFolder: (noteId: string, folderId: string | null) => void;
  onMoveFileToFolder?: (fileId: string, folderId: string | null) => void;
  onImportFiles?: (fileList: FileList | File[], folderId: string | null) => void;
  onSidebarDragStart?: (item: { kind: 'note' | 'file'; id: string; label: string }) => void;
  onSidebarDragEnd?: () => void;
  onExportAll: () => void;
  onOpenSettings: () => void;
  onCloseMobile?: () => void;
}

export const LeftSidebar = memo(function LeftSidebar({
  notes,
  files = [],
  folders,
  noteTagsMap,
  activeNoteId,
  activeFileId = null,
  activeFolderId = null,
  expandedFolderIds,
  searchQuery,
  deferredSearchQuery,
  activeTagFilter,
  saveStatus,
  searchInputRef,
  onSearchChange,
  onClearTagFilter,
  onSelectNote,
  onSelectFile,
  onCreateNote,
  onCreateFolder,
  onMoveFolder,
  onRenameFolder,
  onToggleFolder,
  onCollapseAllFolders,
  onExpandAllFolders,
  onDeleteNoteRequest,
  onDeleteFileRequest,
  onDeleteFolderRequest,
  onMoveNoteToFolder,
  onMoveFileToFolder,
  onImportFiles,
  onSidebarDragStart,
  onSidebarDragEnd,
  onExportAll,
  onOpenSettings,
  onCloseMobile,
}: LeftSidebarProps) {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [creatingParentId, setCreatingParentId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [draggedFileId, setDraggedFileId] = useState<string | null>(null);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [dropTargetFolderId, setDropTargetFolderId] = useState<string | 'root' | null>(null);

  const expandedSet = useMemo(() => new Set(expandedFolderIds), [expandedFolderIds]);
  const isFiltering = Boolean(deferredSearchQuery.trim() || activeTagFilter);

  const filteredNotes = useMemo(
    () => filterNotes(notes, deferredSearchQuery, activeTagFilter, noteTagsMap),
    [notes, deferredSearchQuery, activeTagFilter, noteTagsMap]
  );

  const filteredFiles = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    if (!q || activeTagFilter) return [];
    return files.filter((f) => f.name.toLowerCase().includes(q));
  }, [files, deferredSearchQuery, activeTagFilter]);

  const rootFolders = useMemo(() => {
    const knownIds = new Set(folders.map((f) => f.id));
    return folders
      .filter((f) => !f.parentId || !knownIds.has(f.parentId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [folders]);

  const creatingParentFolder = creatingParentId
    ? folders.find((f) => f.id === creatingParentId) ?? null
    : null;

  const notesByFolder = useMemo(() => {
    const map = new Map<string | null, Note[]>();
    for (const note of [...notes].sort((a, b) => a.title.localeCompare(b.title))) {
      const key = note.folderId ?? null;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(note);
    }
    return map;
  }, [notes]);

  const filesByFolder = useMemo(() => {
    const map = new Map<string | null, VaultFile[]>();
    for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
      const key = file.folderId ?? null;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(file);
    }
    return map;
  }, [files]);

  const startCreateFolder = (parentId: string | null) => {
    setCreatingParentId(parentId);
    setNewFolderName('');
    setCreatingFolder(true);
  };

  const handleCreateFolderSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed, creatingParentId);
    setNewFolderName('');
    setCreatingFolder(false);
    setCreatingParentId(null);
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
          e.dataTransfer.setData('text/folio-note-id', note.id);
          e.dataTransfer.effectAllowed = 'move';
          onSidebarDragStart?.({ kind: 'note', id: note.id, label: note.title || 'Untitled' });
        }}
        onDragEnd={() => {
          setDraggedNoteId(null);
          setDropTargetFolderId(null);
          onSidebarDragEnd?.();
        }}
        className={`group flex items-center gap-1 rounded-md pr-1 transition-colors duration-150 ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
        }`}
        style={{ paddingLeft: nested ? '0.6rem' : '0.5rem' }}
      >
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            onSelectNote(note.id, e.ctrlKey || e.metaKey);
            onCloseMobile?.();
          }}
          onAuxClick={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              onSelectNote(note.id, true);
            }
          }}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
            <FileText
              className={`h-3.5 w-3.5 shrink-0 transition-colors duration-150 ${
                isActive
                  ? 'text-[var(--accent-text)]'
                  : 'text-[var(--text-faint)] group-hover:text-[var(--text-muted)]'
              }`}
            />
          </span>
          <span className="truncate leading-none">{note.title || 'Untitled'}</span>
        </button>
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            onDeleteNoteRequest(note);
          }}
          aria-label={`Delete note "${note.title}"`}
          title={`Delete "${note.title}"`}
          className="rounded p-1 text-[var(--text-faint)] opacity-0 transition-opacity duration-150 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--accent)] group-hover:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  const renderFileRow = (file: VaultFile, nested = false) => {
    const isActive = file.id === activeFileId;
    return (
      <div
        key={file.id}
        draggable={!isFiltering}
        onDragStart={(e) => {
          setDraggedFileId(file.id);
          e.dataTransfer.setData('text/folio-file-id', file.id);
          e.dataTransfer.setData('text/plain', file.name);
          e.dataTransfer.effectAllowed = 'move';
          onSidebarDragStart?.({ kind: 'file', id: file.id, label: file.name });
        }}
        onDragEnd={() => {
          setDraggedFileId(null);
          setDropTargetFolderId(null);
          onSidebarDragEnd?.();
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button[data-delete-file]')) return;
          onSelectFile?.(file.id, e.ctrlKey || e.metaKey);
          onCloseMobile?.();
        }}
        className={`group flex cursor-pointer items-center gap-1 rounded-md pr-1 transition-colors duration-150 ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
        }`}
        style={{ paddingLeft: nested ? '0.6rem' : '0.5rem' }}
      >
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            onSelectFile?.(file.id, e.ctrlKey || e.metaKey);
            onCloseMobile?.();
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <span className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-[1px] font-mono text-[9px] font-semibold uppercase leading-none text-[var(--text-muted)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate py-0.5 leading-[1.6]">{file.name}</span>
        </button>
        {onDeleteFileRequest && (
          <button
            type="button"
            draggable={false}
            data-delete-file="true"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteFileRequest(file);
            }}
            aria-label={`Delete file "${file.name}"`}
            title={`Delete "${file.name}"`}
            className="rounded p-1 text-[var(--text-faint)] opacity-0 transition-opacity duration-150 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--accent)] group-hover:opacity-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  const renderFolder = (folder: Folder, depth = 0) => {
    const isExpanded = expandedSet.has(folder.id);
    const childFolders = getFolderChildren(folders, folder.id);
    const folderNotes = notesByFolder.get(folder.id) ?? [];
    const folderFiles = filesByFolder.get(folder.id) ?? [];
    const subtreeIds = getSubtreeFolderIds(folders, folder.id);
    const totalCount =
      notes.filter((n) => n.folderId && subtreeIds.has(n.folderId)).length +
      files.filter((f) => f.folderId && subtreeIds.has(f.folderId)).length;
    const isRenaming = renamingFolderId === folder.id;
    const isDropTarget = dropTargetFolderId === folder.id;
    const hasDirectItems = childFolders.length > 0 || folderNotes.length > 0 || folderFiles.length > 0;

    return (
      <div
        key={folder.id}
        draggable={!isFiltering && !isRenaming}
        onDragStart={(e) => {
          e.stopPropagation();
          setDraggedFolderId(folder.id);
          e.dataTransfer.setData('text/folio-folder-id', folder.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggedFolderId(null);
          setDropTargetFolderId(null);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = e.dataTransfer.types.includes('Files') ? 'copy' : 'move';
          setDropTargetFolderId(folder.id);
        }}
        onDragLeave={() => {
          if (dropTargetFolderId === folder.id) setDropTargetFolderId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropTargetFolderId(null);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onImportFiles?.(e.dataTransfer.files, folder.id);
            return;
          }
          const incomingFolderId = draggedFolderId || e.dataTransfer.getData('text/folio-folder-id');
          if (incomingFolderId) {
            setDraggedFolderId(null);
            if (canMoveFolder(folders, incomingFolderId, folder.id)) {
              onMoveFolder?.(incomingFolderId, folder.id);
            }
            return;
          }
          const fileId = draggedFileId || e.dataTransfer.getData('text/folio-file-id');
          if (fileId) {
            onMoveFileToFolder?.(fileId, folder.id);
            setDraggedFileId(null);
            return;
          }
          const noteId = draggedNoteId || e.dataTransfer.getData('text/plain');
          if (noteId) onMoveNoteToFolder(noteId, folder.id);
          setDraggedNoteId(null);
        }}
        className={`rounded-md transition-colors duration-150 ${
          isDropTarget ? 'bg-[var(--bg-hover)] ring-1 ring-[var(--border-strong)]' : ''
        }`}
      >
        <div
          className={`group flex items-center gap-0.5 rounded-md pr-1 transition-colors duration-150 hover:bg-[var(--bg-hover)] ${
            activeFolderId === folder.id ? 'bg-[var(--bg-active)]/70' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => onToggleFolder(folder.id)}
            aria-expanded={isExpanded}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <ChevronDown
              data-expanded={isExpanded}
              className="folder-tree-chevron h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]"
            />
            {isExpanded ? (
              <FolderOpen
                className="h-3.5 w-3.5 shrink-0 text-[var(--accent-muted)]"
                style={folder.color ? { color: folder.color } : undefined}
              />
            ) : (
              <FolderIcon
                className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                style={folder.color ? { color: folder.color } : undefined}
              />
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
                <span className="truncate whitespace-nowrap py-0.5 leading-[1.6]">{folder.name}</span>
                <span className="ml-auto pl-1 font-mono text-[11px] font-normal text-[var(--text-faint)] tabular-nums">
                  {totalCount}
                </span>
              </>
            )}
          </button>

          {!isRenaming && (
            <div className="flex max-w-0 shrink-0 items-center overflow-hidden opacity-0 transition-[max-width,opacity] duration-150 focus-within:max-w-[120px] focus-within:opacity-100 group-hover:max-w-[120px] group-hover:opacity-100">
              <button
                type="button"
                onClick={() => startCreateFolder(folder.id)}
                aria-label={`New subfolder in "${folder.name}"`}
                title={`New subfolder in ${folder.name}`}
                className="rounded p-1 text-[var(--text-faint)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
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

        <div
          data-expanded={isExpanded}
          aria-hidden={!isExpanded}
          className="folder-tree-collapse"
        >
          <div className="overflow-hidden">
            <div className="ml-3 mt-0.5 space-y-0.5 border-l border-[var(--border-subtle)] pl-1.5 pb-0.5">
              {hasDirectItems ? (
                <>
                  {childFolders.map((sub) => renderFolder(sub, depth + 1))}
                  {folderNotes.map((n) => renderNoteRow(n, true))}
                  {folderFiles.map((f) => renderFileRow(f, true))}
                </>
              ) : (
                <p className="py-1 pl-2 text-xs text-[var(--text-faint)] whitespace-nowrap">
                  Empty folder
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const rootNotes = notesByFolder.get(null) ?? [];
  const rootFiles = filesByFolder.get(null) ?? [];

  return (
    <aside
      aria-label="Vault file explorer"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDropTargetFolderId('root');
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target && dropTargetFolderId === 'root') {
          setDropTargetFolderId(null);
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        setDropTargetFolderId(null);
        onImportFiles?.(e.dataTransfer.files, null);
      }}
      className={`@container surface-sidebar flex h-full w-full min-w-0 flex-col overflow-hidden border-r border-[#e4e4e7] transition-colors duration-180 dark:border-[#27272a] ${
        dropTargetFolderId === 'root' ? 'ring-1 ring-inset ring-[var(--border-strong)]' : ''
      }`}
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
      <div className="space-y-2.5 border-b border-[var(--border-subtle)] p-2.5">
        <div className="relative min-w-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-faint)]"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search notes…"
            aria-label="Search notes by title or content"
            className="min-w-0 w-full truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1.5 pr-7 @[260px]:pr-14 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-faint)] transition-colors duration-150 focus:border-[var(--border-strong)] focus:outline-none"
          />
          {!searchQuery && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 font-mono text-[10px] text-[var(--text-faint)] @[260px]:inline"
            >
              Ctrl+P
            </span>
          )}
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

        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onCreateNote(null)}
            className="motion-press flex h-[30px] min-w-0 flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-1.5 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
            <span>New Note</span>
          </button>
          <button
            type="button"
            onClick={() => startCreateFolder(activeFolderId ?? null)}
            aria-label="New Folder"
            title={activeFolderId ? 'New Subfolder in current folder' : 'New Folder'}
            className="motion-press flex h-[30px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5 shrink-0" />
            <span>New Folder</span>
          </button>
          <button
            type="button"
            disabled={folders.length === 0}
            onClick={() => {
              if (expandedFolderIds.length > 0) {
                onCollapseAllFolders();
              } else {
                onExpandAllFolders?.();
              }
            }}
            aria-label={expandedFolderIds.length > 0 ? 'Collapse All Folders' : 'Expand All Folders'}
            title={expandedFolderIds.length > 0 ? 'Collapse All Folders' : 'Expand All Folders'}
            className="motion-press flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--border-subtle)] disabled:hover:bg-[var(--bg-surface)] disabled:hover:text-[var(--text-secondary)]"
          >
            {expandedFolderIds.length > 0 ? (
              <ChevronsDownUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5" />
            )}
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
            placeholder={
              creatingParentFolder
                ? `Subfolder in "${creatingParentFolder.name}"...`
                : 'Folder name...'
            }
            aria-label="New folder name"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCreatingFolder(false);
                setCreatingParentId(null);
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
          <div className="flex items-center gap-1">
            <span>{isFiltering ? 'Search results' : 'Files'}</span>
            {!isFiltering && (
              <button
                type="button"
                onClick={onCollapseAllFolders}
                disabled={expandedFolderIds.length === 0}
                title="Collapse all folders"
                aria-label="Collapse all folders"
                className="flex h-5 w-5 items-center justify-center rounded text-[var(--text-faint)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[var(--text-faint)]"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <span className="font-mono text-[11px] tabular-nums">
            {isFiltering ? filteredNotes.length + filteredFiles.length : notes.length + files.length}
          </span>
        </div>

        {isFiltering ? (
          filteredNotes.length > 0 || filteredFiles.length > 0 ? (
            <div className="space-y-0.5">
              {filteredNotes.map((note) => renderNoteRow(note, false))}
              {filteredFiles.map((file) => renderFileRow(file, false))}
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
            {rootFolders.map((folder) => renderFolder(folder, 0))}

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
                setDropTargetFolderId(null);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  onImportFiles?.(e.dataTransfer.files, null);
                  return;
                }
                const incomingFolderId =
                  draggedFolderId || e.dataTransfer.getData('text/folio-folder-id');
                if (incomingFolderId) {
                  setDraggedFolderId(null);
                  onMoveFolder?.(incomingFolderId, null);
                  return;
                }
                const fileId = draggedFileId || e.dataTransfer.getData('text/folio-file-id');
                if (fileId) {
                  onMoveFileToFolder?.(fileId, null);
                  setDraggedFileId(null);
                  return;
                }
                const noteId = draggedNoteId || e.dataTransfer.getData('text/plain');
                if (noteId) onMoveNoteToFolder(noteId, null);
                setDraggedNoteId(null);
              }}
              className={`space-y-0.5 rounded-md pt-0.5 ${
                dropTargetFolderId === 'root' ? 'bg-[var(--bg-hover)] ring-1 ring-[var(--border-strong)]' : ''
              }`}
            >
              {rootNotes.map((note) => renderNoteRow(note, false))}
              {rootFiles.map((file) => renderFileRow(file, false))}
            </div>

            {notes.length === 0 && folders.length === 0 && files.length === 0 && (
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
