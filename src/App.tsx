/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EditorPane } from './components/EditorPane';
import { GraphView } from './components/GraphView';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { createSeedVault, VAULT_STORAGE_KEY } from './data/seed';
import type { EditorMode, Folder, Note, VaultState } from './types/vault';
import {
  computeBacklinks,
  computeOutgoingLinks,
  computeTagIndex,
  createId,
  findNoteByTitle,
  formatVaultAsCombinedMarkdown,
  generateUniqueTitle,
  getDescendantFolderIds,
  isValidVaultState,
  renameWikiLinksInContent,
  sanitizeFilename,
} from './utils/vault';

type PendingDialog =
  | { type: 'delete-note'; note: Note }
  | { type: 'delete-folder'; folder: Folder }
  | { type: 'reset-vault' }
  | null;

function loadInitialVault(): VaultState {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return createSeedVault();
    const parsed: unknown = JSON.parse(raw);
    if (!isValidVaultState(parsed)) return createSeedVault();
    return {
      notes: parsed.notes,
      folders: parsed.folders,
      activeNoteId:
        parsed.activeNoteId && parsed.notes.some((n) => n.id === parsed.activeNoteId)
          ? parsed.activeNoteId
          : parsed.notes[0]?.id ?? null,
      expandedFolderIds: Array.isArray(parsed.expandedFolderIds)
        ? parsed.expandedFolderIds
        : [],
      editorMode:
        parsed.editorMode === 'write' ||
        parsed.editorMode === 'split' ||
        parsed.editorMode === 'preview'
          ? parsed.editorMode
          : 'split',
      leftSidebarOpen:
        typeof parsed.leftSidebarOpen === 'boolean' ? parsed.leftSidebarOpen : true,
      rightSidebarOpen:
        typeof parsed.rightSidebarOpen === 'boolean' ? parsed.rightSidebarOpen : true,
    };
  } catch {
    return createSeedVault();
  }
}

async function saveMarkdownFile(filename: string, content: string): Promise<{ saved: boolean; filename: string }> {
  if (window.folioDesktop?.isDesktop) {
    const result = await window.folioDesktop.saveMarkdown(filename, content);
    return { saved: result.saved, filename: result.filename ?? filename };
  }
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return { saved: true, filename };
}

export default function App() {
  const [vault, setVault] = useState<VaultState>(loadInitialVault);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [graphOpen, setGraphOpen] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [dialog, setDialog] = useState<PendingDialog>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  // Persist vault state to localStorage automatically
  useEffect(() => {
    try {
      window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
    } catch {
      // Storage quota or privacy mode fallback
    }
  }, [vault]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const activeNote = useMemo(
    () => vault.notes.find((n) => n.id === vault.activeNoteId) ?? null,
    [vault.notes, vault.activeNoteId]
  );

  const backlinks = useMemo(
    () => computeBacklinks(vault.notes, vault.folders, activeNote),
    [vault.notes, vault.folders, activeNote]
  );

  const outgoingLinks = useMemo(
    () => computeOutgoingLinks(vault.notes, activeNote),
    [vault.notes, activeNote]
  );

  const tagIndex = useMemo(() => computeTagIndex(vault.notes), [vault.notes]);

  const handleCreateNote = useCallback(
    (folderId: string | null = null, explicitTitle?: string) => {
      const now = Date.now();
      let createdTitle = '';
      setVault((prev) => {
        const title = explicitTitle?.trim()
          ? generateUniqueTitle(prev.notes, explicitTitle.trim())
          : generateUniqueTitle(prev.notes, 'Untitled');
        createdTitle = title;
        const newNote: Note = {
          id: createId('note'),
          title,
          content: `# ${title}\n\n`,
          folderId,
          createdAt: now,
          updatedAt: now,
        };
        const expandedFolderIds =
          folderId && !prev.expandedFolderIds.includes(folderId)
            ? [...prev.expandedFolderIds, folderId]
            : prev.expandedFolderIds;
        return {
          ...prev,
          notes: [newNote, ...prev.notes],
          activeNoteId: newNote.id,
          expandedFolderIds,
        };
      });
      setGraphOpen(false);
      setMobileLeftOpen(false);
      if (createdTitle) showToast(`Created "${createdTitle}"`);
    },
    [showToast]
  );

  const handleCreateFolder = useCallback(
    (name: string, parentId: string | null) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const folder: Folder = {
        id: createId('folder'),
        name: trimmed,
        parentId,
        createdAt: Date.now(),
      };
      setVault((prev) => ({
        ...prev,
        folders: [...prev.folders, folder],
        expandedFolderIds: [...prev.expandedFolderIds, folder.id],
      }));
      showToast(`Created folder "${trimmed}"`);
    },
    [showToast]
  );

  const handleRenameFolder = useCallback((folderId: string, name: string) => {
    setVault((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => (f.id === folderId ? { ...f, name } : f)),
    }));
  }, []);

  const handleToggleFolder = useCallback((folderId: string) => {
    setVault((prev) => {
      const exists = prev.expandedFolderIds.includes(folderId);
      return {
        ...prev,
        expandedFolderIds: exists
          ? prev.expandedFolderIds.filter((id) => id !== folderId)
          : [...prev.expandedFolderIds, folderId],
      };
    });
  }, []);

  const handleSelectNote = useCallback((noteId: string) => {
    setVault((prev) => ({ ...prev, activeNoteId: noteId }));
    setGraphOpen(false);
  }, []);

  const handleUpdateTitle = useCallback(
    (noteId: string, rawNewTitle: string) => {
      const desired = rawNewTitle.trim();
      if (!desired) return;
      setVault((prev) => {
        const target = prev.notes.find((n) => n.id === noteId);
        if (!target || target.title === desired) return prev;
        const others = prev.notes.filter((n) => n.id !== noteId);
        const uniqueTitle = generateUniqueTitle(others, desired);
        const oldTitle = target.title;
        const now = Date.now();
        return {
          ...prev,
          notes: prev.notes.map((n) => {
            if (n.id === noteId) {
              return { ...n, title: uniqueTitle, updatedAt: now };
            }
            const rewritten = renameWikiLinksInContent(n.content, oldTitle, uniqueTitle);
            return rewritten !== n.content ? { ...n, content: rewritten, updatedAt: now } : n;
          }),
        };
      });
    },
    []
  );

  const handleUpdateContent = useCallback((noteId: string, newContent: string) => {
    const now = Date.now();
    setVault((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, content: newContent, updatedAt: now } : n
      ),
    }));
  }, []);

  const handleOpenWikiLink = useCallback(
    (targetTitle: string) => {
      const trimmed = targetTitle.trim();
      if (!trimmed) return;
      const existing = findNoteByTitle(vault.notes, trimmed);
      if (existing) {
        setVault((prev) => ({ ...prev, activeNoteId: existing.id }));
        setGraphOpen(false);
        return;
      }
      handleCreateNote(null, trimmed);
    },
    [vault.notes, handleCreateNote]
  );

  const handleMoveNoteToFolder = useCallback((noteId: string, folderId: string | null) => {
    setVault((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, folderId, updatedAt: Date.now() } : n
      ),
      expandedFolderIds:
        folderId && !prev.expandedFolderIds.includes(folderId)
          ? [...prev.expandedFolderIds, folderId]
          : prev.expandedFolderIds,
    }));
  }, []);

  const handleSelectTag = useCallback((tag: string) => {
    setActiveTagFilter((prev) => (prev === tag ? null : tag));
    if (window.innerWidth < 1024) {
      setMobileLeftOpen(true);
    } else {
      setVault((prev) => ({ ...prev, leftSidebarOpen: true }));
    }
  }, []);

  const handleChangeMode = useCallback((mode: EditorMode) => {
    setGraphOpen(false);
    setVault((prev) => ({ ...prev, editorMode: mode }));
  }, []);

  const handleToggleLeftSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setMobileLeftOpen((prev) => !prev);
      setMobileRightOpen(false);
    } else {
      setVault((prev) => ({ ...prev, leftSidebarOpen: !prev.leftSidebarOpen }));
    }
  }, []);

  const handleToggleRightSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setMobileRightOpen((prev) => !prev);
      setMobileLeftOpen(false);
    } else {
      setVault((prev) => ({ ...prev, rightSidebarOpen: !prev.rightSidebarOpen }));
    }
  }, []);

  const handleExportCurrent = useCallback(() => {
    if (!activeNote) return;
    const filename = `${sanitizeFilename(activeNote.title)}.md`;
    void saveMarkdownFile(filename, activeNote.content).then((result) => {
      if (result.saved) showToast(`Exported ${result.filename}`);
    });
  }, [activeNote, showToast]);

  const handleExportAll = useCallback(() => {
    if (vault.notes.length === 0) {
      showToast('No notes to export');
      return;
    }
    const combined = formatVaultAsCombinedMarkdown(vault.notes, vault.folders);
    void saveMarkdownFile('folio-vault-export.md', combined).then((result) => {
      if (result.saved) showToast(`Exported ${vault.notes.length} notes`);
    });
  }, [vault.notes, vault.folders, showToast]);

  const confirmDialogAction = useCallback(() => {
    if (!dialog) return;
    if (dialog.type === 'delete-note') {
      const targetId = dialog.note.id;
      const targetTitle = dialog.note.title;
      setVault((prev) => {
        const remaining = prev.notes.filter((n) => n.id !== targetId);
        const nextActive =
          prev.activeNoteId === targetId ? remaining[0]?.id ?? null : prev.activeNoteId;
        return {
          ...prev,
          notes: remaining,
          activeNoteId: nextActive,
        };
      });
      showToast(`Deleted "${targetTitle}"`);
    } else if (dialog.type === 'delete-folder') {
      const targetIds = getDescendantFolderIds(vault.folders, dialog.folder.id);
      const folderName = dialog.folder.name;
      setVault((prev) => ({
        ...prev,
        folders: prev.folders.filter((f) => !targetIds.has(f.id)),
        notes: prev.notes.map((n) =>
          n.folderId && targetIds.has(n.folderId) ? { ...n, folderId: null } : n
        ),
        expandedFolderIds: prev.expandedFolderIds.filter((id) => !targetIds.has(id)),
      }));
      showToast(`Removed folder "${folderName}"`);
    } else if (dialog.type === 'reset-vault') {
      const fresh = createSeedVault();
      setVault(fresh);
      setSearchQuery('');
      setActiveTagFilter(null);
      setGraphOpen(false);
      showToast('Restored sample notes');
    }
    setDialog(null);
  }, [dialog, vault.folders, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote(null);
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setGraphOpen(false);
        setVault((prev) => {
          const order: EditorMode[] = ['write', 'split', 'preview'];
          const next = order[(order.indexOf(prev.editorMode) + 1) % order.length];
          return { ...prev, editorMode: next };
        });
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGraphOpen((prev) => !prev);
        return;
      }
      if (mod && e.key === '\\') {
        e.preventDefault();
        handleToggleLeftSidebar();
        return;
      }
      if (e.key === 'Escape') {
        if (dialog) {
          setDialog(null);
        } else if (graphOpen) {
          setGraphOpen(false);
        } else if (mobileLeftOpen || mobileRightOpen) {
          setMobileLeftOpen(false);
          setMobileRightOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, graphOpen, mobileLeftOpen, mobileRightOpen, handleCreateNote, handleToggleLeftSidebar]);

  const leftSidebarContent = (
    <LeftSidebar
      notes={vault.notes}
      folders={vault.folders}
      activeNoteId={vault.activeNoteId}
      expandedFolderIds={vault.expandedFolderIds}
      searchQuery={searchQuery}
      activeTagFilter={activeTagFilter}
      onSearchChange={setSearchQuery}
      onClearTagFilter={() => setActiveTagFilter(null)}
      onSelectNote={handleSelectNote}
      onCreateNote={handleCreateNote}
      onCreateFolder={handleCreateFolder}
      onRenameFolder={handleRenameFolder}
      onToggleFolder={handleToggleFolder}
      onDeleteNoteRequest={(note) => setDialog({ type: 'delete-note', note })}
      onDeleteFolderRequest={(folder) => setDialog({ type: 'delete-folder', folder })}
      onMoveNoteToFolder={handleMoveNoteToFolder}
      onExportAll={handleExportAll}
      onResetVaultRequest={() => setDialog({ type: 'reset-vault' })}
      onCloseMobile={() => setMobileLeftOpen(false)}
    />
  );

  const rightSidebarContent = (
    <RightSidebar
      activeNoteTitle={activeNote?.title ?? null}
      backlinks={backlinks}
      outgoingLinks={outgoingLinks}
      tags={tagIndex}
      activeTagFilter={activeTagFilter}
      onOpenNoteById={handleSelectNote}
      onOpenWikiLink={handleOpenWikiLink}
      onSelectTag={handleSelectTag}
      onCloseMobile={() => setMobileRightOpen(false)}
    />
  );

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-[#1e1e1e] text-[#dcddde]">
      {/* Desktop Left Sidebar */}
      {vault.leftSidebarOpen && (
        <div className="hidden h-full w-[264px] shrink-0 lg:block">
          {leftSidebarContent}
        </div>
      )}

      {/* Mobile Left Drawer */}
      {mobileLeftOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="h-full w-[280px] max-w-[85vw] shadow-2xl shadow-black/60">
            {leftSidebarContent}
          </div>
          <button
            type="button"
            aria-label="Dismiss file explorer"
            onClick={() => setMobileLeftOpen(false)}
            className="flex-1 bg-black/60"
          />
        </div>
      )}

      {/* Center Pane: Editor or Interactive Graph View */}
      <div className="flex min-w-0 flex-1 flex-col">
        {graphOpen ? (
          <GraphView
            notes={vault.notes}
            activeNoteId={vault.activeNoteId}
            onOpenNoteById={handleSelectNote}
            onOpenWikiLink={handleOpenWikiLink}
            onClose={() => setGraphOpen(false)}
          />
        ) : (
          <EditorPane
            note={activeNote}
            notes={vault.notes}
            folders={vault.folders}
            editorMode={vault.editorMode}
            leftSidebarOpen={vault.leftSidebarOpen}
            rightSidebarOpen={vault.rightSidebarOpen}
            graphOpen={graphOpen}
            onToggleLeftSidebar={handleToggleLeftSidebar}
            onToggleRightSidebar={handleToggleRightSidebar}
            onToggleGraph={() => setGraphOpen((prev) => !prev)}
            onChangeMode={handleChangeMode}
            onUpdateTitle={handleUpdateTitle}
            onUpdateContent={handleUpdateContent}
            onOpenWikiLink={handleOpenWikiLink}
            onSelectTag={handleSelectTag}
            onExportCurrent={handleExportCurrent}
            onCreateNote={() => handleCreateNote(null)}
          />
        )}
      </div>

      {/* Desktop Right Sidebar */}
      {vault.rightSidebarOpen && (
        <div className="hidden h-full w-[272px] shrink-0 lg:block">
          {rightSidebarContent}
        </div>
      )}

      {/* Mobile Right Drawer */}
      {mobileRightOpen && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
          <button
            type="button"
            aria-label="Dismiss connections panel"
            onClick={() => setMobileRightOpen(false)}
            className="flex-1 bg-black/60"
          />
          <div className="h-full w-[280px] max-w-[85vw] shadow-2xl shadow-black/60">
            {rightSidebarContent}
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={dialog !== null}
        title={
          dialog?.type === 'delete-note'
            ? `Delete "${dialog.note.title}"?`
            : dialog?.type === 'delete-folder'
              ? `Remove folder "${dialog.folder.name}"?`
              : 'Restore sample notes?'
        }
        description={
          dialog?.type === 'delete-note'
            ? 'This permanently removes the note from local storage. Backlinks pointing to it will become unresolved links.'
            : dialog?.type === 'delete-folder'
              ? 'Notes inside this folder will be kept and moved back to the root of your vault.'
              : 'This replaces your current local vault with the default interconnected sample notes.'
        }
        confirmLabel={
          dialog?.type === 'delete-note'
            ? 'Delete Note'
            : dialog?.type === 'delete-folder'
              ? 'Remove Folder'
              : 'Restore Samples'
        }
        onConfirm={confirmDialogAction}
        onCancel={() => setDialog(null)}
      />

      {/* Ephemeral Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-md border border-[#3a3a44] bg-[#242429] px-3.5 py-2 text-xs font-medium text-[#f1f2f5] shadow-xl shadow-black/45"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
