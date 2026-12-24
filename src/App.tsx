/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarView } from './components/CalendarView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EditorPane } from './components/EditorPane';
import { GraphView } from './components/GraphView';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { SettingsModal } from './components/SettingsModal';
import { createSeedVault, VAULT_STORAGE_KEY } from './data/seed';
import { useAnimatedPresence } from './hooks/useAnimatedPresence';
import type {
  AppSettings,
  CustomThemePalette,
  SaveStatus,
} from './types/settings';
import type { EditorMode, Folder, Note, VaultState } from './types/vault';
import { countWords, extractTags } from './utils/markdown';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  applyTypographyToDocument,
  loadInitialSettings,
} from './utils/settings';
import {
  applyThemeTokensToDocument,
  resolveThemeTokens,
} from './utils/themes';
import {
  computeBacklinks,
  computeOutgoingLinks,
  createId,
  findNoteByTitle,
  formatVaultAsCombinedMarkdown,
  generateUniqueTitle,
  getDescendantFolderIds,
  isValidVaultState,
  renameWikiLinksInContent,
  sanitizeFilename,
} from './utils/vault';
import { buildNotesZipEntries, buildZipArchive } from './utils/zip';

type PendingDialog =
  | { type: 'delete-note'; note: Note }
  | { type: 'delete-folder'; folder: Folder }
  | { type: 'reset-vault' }
  | null;

const SAVE_DEBOUNCE_MS = 350;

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

async function saveMarkdownFile(
  filename: string,
  content: string
): Promise<{ saved: boolean; filename: string }> {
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

function triggerBinaryDownload(filename: string, bytes: Uint8Array, mimeType: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [vault, setVault] = useState<VaultState>(loadInitialVault);
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [graphOpen, setGraphOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [dialog, setDialog] = useState<PendingDialog>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');

  const mobileLeftPresence = useAnimatedPresence(mobileLeftOpen, 300);
  const mobileRightPresence = useAnimatedPresence(mobileRightOpen, 300);

  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const vaultRef = useRef(vault);
  const hasHydratedVaultRef = useRef(false);
  vaultRef.current = vault;

  const deferredSearchQuery = useDeferredValue(searchQuery);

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

  const flushVaultSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vaultRef.current));
    } catch {
      // Storage quota or privacy mode fallback
    }
    setSaveStatus('saved');
  }, []);

  // Debounced auto-save for vault state with non-intrusive Saving.../Saved status
  useEffect(() => {
    if (!hasHydratedVaultRef.current) {
      hasHydratedVaultRef.current = true;
      try {
        if (!window.localStorage.getItem(VAULT_STORAGE_KEY)) {
          window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
        }
      } catch {
        // Storage quota or privacy mode fallback
      }
      return;
    }
    setSaveStatus('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      try {
        window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
      } catch {
        // Storage quota or privacy mode fallback
      }
      setSaveStatus('saved');
      saveTimerRef.current = null;
    }, SAVE_DEBOUNCE_MS);
  }, [vault]);

  // Flush pending debounced save when unloading/closing tab
  useEffect(() => {
    const onUnload = () => {
      if (saveTimerRef.current !== null) {
        flushVaultSave();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [flushVaultSave]);

  // Persist user settings immediately
  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage quota or privacy mode fallback
    }
  }, [settings]);

  // Apply active theme tokens to CSS custom properties
  const activeThemeTokens = useMemo(
    () =>
      resolveThemeTokens(
        settings.activeThemeId,
        settings.customDraft,
        settings.savedCustomThemes
      ),
    [settings.activeThemeId, settings.customDraft, settings.savedCustomThemes]
  );

  useEffect(() => {
    applyThemeTokensToDocument(activeThemeTokens);
  }, [activeThemeTokens]);

  // Apply typography CSS custom properties & dynamic Google Fonts
  useEffect(() => {
    applyTypographyToDocument(settings);
  }, [settings]);

  const themeKey = useMemo(
    () => `${settings.activeThemeId}:${activeThemeTokens.bgCanvas}:${activeThemeTokens.accent}`,
    [settings.activeThemeId, activeThemeTokens.bgCanvas, activeThemeTokens.accent]
  );

  const activeNote = useMemo(
    () => vault.notes.find((n) => n.id === vault.activeNoteId) ?? null,
    [vault.notes, vault.activeNoteId]
  );

  // Precompute tags once per vault note change for instant filtering and tag explorer
  const noteTagsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const note of vault.notes) {
      map.set(note.id, extractTags(note.content));
    }
    return map;
  }, [vault.notes]);

  const tagIndex = useMemo(() => {
    const tagMap = new Map<string, string[]>();
    for (const [noteId, tags] of noteTagsMap.entries()) {
      for (const tag of tags) {
        if (!tagMap.has(tag)) tagMap.set(tag, []);
        tagMap.get(tag)!.push(noteId);
      }
    }
    return Array.from(tagMap.entries())
      .map(([tag, noteIds]) => ({ tag, count: noteIds.length, noteIds }))
      .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag)));
  }, [noteTagsMap]);

  // Defer link graph recomputation while rapidly typing
  const deferredNotes = useDeferredValue(vault.notes);
  const deferredActiveNote = useMemo(
    () => deferredNotes.find((n) => n.id === vault.activeNoteId) ?? null,
    [deferredNotes, vault.activeNoteId]
  );

  const backlinks = useMemo(
    () => computeBacklinks(deferredNotes, vault.folders, deferredActiveNote),
    [deferredNotes, vault.folders, deferredActiveNote]
  );

  const outgoingLinks = useMemo(
    () => computeOutgoingLinks(deferredNotes, deferredActiveNote),
    [deferredNotes, deferredActiveNote]
  );

  const vaultStats = useMemo(() => {
    const words = vault.notes.reduce((sum, n) => sum + countWords(n.content), 0);
    let bytes = 0;
    try {
      const vaultJson = window.localStorage.getItem(VAULT_STORAGE_KEY) ?? JSON.stringify(vault);
      const settingsJson =
        window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? JSON.stringify(settings);
      bytes = new Blob([vaultJson]).size + new Blob([settingsJson]).size;
    } catch {
      bytes = JSON.stringify(vault).length + JSON.stringify(settings).length;
    }
    return {
      notes: vault.notes.length,
      folders: vault.folders.length,
      words,
      storageKb: (bytes / 1024).toFixed(1),
    };
  }, [vault, settings, settingsOpen]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSaveCustomTheme = useCallback(
    (name: string, palette: CustomThemePalette) => {
      const id = createId('theme');
      setSettings((prev) => ({
        ...prev,
        activeThemeId: id,
        customDraft: palette,
        savedCustomThemes: [
          ...prev.savedCustomThemes,
          { id, name, palette, createdAt: Date.now() },
        ],
      }));
      showToast(`Saved theme "${name}"`);
    },
    [showToast]
  );

  const handleDeleteCustomTheme = useCallback(
    (themeId: string) => {
      setSettings((prev) => ({
        ...prev,
        activeThemeId: prev.activeThemeId === themeId ? 'obsidian-dark' : prev.activeThemeId,
        savedCustomThemes: prev.savedCustomThemes.filter((t) => t.id !== themeId),
      }));
      showToast('Deleted custom theme');
    },
    [showToast]
  );

  const handleResetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    showToast('Settings reset to defaults');
  }, [showToast]);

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
    setCalendarOpen(false);
  }, []);

  const handleUpdateTitle = useCallback((noteId: string, rawNewTitle: string) => {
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
  }, []);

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
      const existing = findNoteByTitle(vaultRef.current.notes, trimmed);
      if (existing) {
        setVault((prev) => ({ ...prev, activeNoteId: existing.id }));
        setGraphOpen(false);
        setCalendarOpen(false);
        return;
      }
      setCalendarOpen(false);
      handleCreateNote(null, trimmed);
    },
    [handleCreateNote]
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

  const handleClearTagFilter = useCallback(() => {
    setActiveTagFilter(null);
  }, []);

  const handleChangeMode = useCallback((mode: EditorMode) => {
    setGraphOpen(false);
    setCalendarOpen(false);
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

  const handleToggleGraph = useCallback(() => {
    setCalendarOpen(false);
    setGraphOpen((prev) => !prev);
  }, []);

  const handleToggleCalendar = useCallback(() => {
    setGraphOpen(false);
    setCalendarOpen((prev) => !prev);
  }, []);

  const handleCreateNoteForDate = useCallback(
    (dateKey: string): Note => {
      const current = vaultRef.current;
      const journalFolder = current.folders.find((f) => f.name.toLowerCase() === 'journal');
      const title = generateUniqueTitle(current.notes, dateKey);
      const now = Date.now();
      const note: Note = {
        id: createId('note'),
        title,
        content: `# ${title}\n\n#daily\n\n- [ ] `,
        folderId: journalFolder?.id ?? null,
        dateKey,
        createdAt: now,
        updatedAt: now,
      };
      setVault((prev) => ({
        ...prev,
        notes: [...prev.notes, note],
        expandedFolderIds:
          note.folderId && !prev.expandedFolderIds.includes(note.folderId)
            ? [...prev.expandedFolderIds, note.folderId]
            : prev.expandedFolderIds,
      }));
      showToast(`Created note for ${dateKey}`);
      return note;
    },
    [showToast]
  );

  const handleOpenSettings = useCallback(() => {
    setMobileLeftOpen(false);
    setMobileRightOpen(false);
    setSettingsOpen(true);
  }, []);

  const handleExportCurrent = useCallback(() => {
    const current = vaultRef.current.notes.find((n) => n.id === vaultRef.current.activeNoteId);
    if (!current) return;
    const filename = `${sanitizeFilename(current.title)}.md`;
    void saveMarkdownFile(filename, current.content).then((result) => {
      if (result.saved) showToast(`Exported ${result.filename}`);
    });
  }, [showToast]);

  const handleExportAll = useCallback(() => {
    const current = vaultRef.current;
    if (current.notes.length === 0) {
      showToast('No notes to export');
      return;
    }
    const combined = formatVaultAsCombinedMarkdown(current.notes, current.folders);
    void saveMarkdownFile('folio-vault-export.md', combined).then((result) => {
      if (result.saved) showToast(`Exported ${current.notes.length} notes`);
    });
  }, [showToast]);

  const handleExportZip = useCallback(() => {
    const current = vaultRef.current;
    if (current.notes.length === 0) {
      showToast('No notes to export');
      return;
    }
    const entries = buildNotesZipEntries(current.notes, current.folders);
    const zipBytes = buildZipArchive(entries);
    triggerBinaryDownload('folio-notes-backup.zip', zipBytes, 'application/zip');
    showToast(`Exported ${entries.length} notes as ZIP`);
  }, [showToast]);

  const handleExportJson = useCallback(() => {
    const current = vaultRef.current;
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'Folio',
        notes: current.notes,
        folders: current.folders,
        settings,
      },
      null,
      2
    );
    const bytes = new TextEncoder().encode(payload);
    triggerBinaryDownload('folio-vault-backup.json', bytes, 'application/json');
    showToast(`Exported ${current.notes.length} notes as JSON`);
  }, [settings, showToast]);

  const handleDeleteNoteRequest = useCallback((note: Note) => {
    setDialog({ type: 'delete-note', note });
  }, []);

  const handleDeleteFolderRequest = useCallback((folder: Folder) => {
    setDialog({ type: 'delete-folder', folder });
  }, []);

  const handleResetVaultRequest = useCallback(() => {
    setDialog({ type: 'reset-vault' });
  }, []);

  const handleCloseMobileLeft = useCallback(() => setMobileLeftOpen(false), []);
  const handleCloseMobileRight = useCallback(() => setMobileRightOpen(false), []);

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
      if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
        return;
      }
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote(null);
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setGraphOpen(false);
        setCalendarOpen(false);
        setVault((prev) => {
          const order: EditorMode[] = ['write', 'split', 'preview'];
          const next = order[(order.indexOf(prev.editorMode) + 1) % order.length];
          return { ...prev, editorMode: next };
        });
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setGraphOpen(false);
        setCalendarOpen((prev) => !prev);
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setCalendarOpen(false);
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
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (graphOpen) {
          setGraphOpen(false);
        } else if (calendarOpen) {
          setCalendarOpen(false);
        } else if (mobileLeftOpen || mobileRightOpen) {
          setMobileLeftOpen(false);
          setMobileRightOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    dialog,
    settingsOpen,
    graphOpen,
    calendarOpen,
    mobileLeftOpen,
    mobileRightOpen,
    handleCreateNote,
    handleToggleLeftSidebar,
  ]);

  const leftSidebarContent = (
    <LeftSidebar
      notes={vault.notes}
      folders={vault.folders}
      noteTagsMap={noteTagsMap}
      activeNoteId={vault.activeNoteId}
      expandedFolderIds={vault.expandedFolderIds}
      searchQuery={searchQuery}
      deferredSearchQuery={deferredSearchQuery}
      activeTagFilter={activeTagFilter}
      saveStatus={saveStatus}
      onSearchChange={setSearchQuery}
      onClearTagFilter={handleClearTagFilter}
      onSelectNote={handleSelectNote}
      onCreateNote={handleCreateNote}
      onCreateFolder={handleCreateFolder}
      onRenameFolder={handleRenameFolder}
      onToggleFolder={handleToggleFolder}
      onDeleteNoteRequest={handleDeleteNoteRequest}
      onDeleteFolderRequest={handleDeleteFolderRequest}
      onMoveNoteToFolder={handleMoveNoteToFolder}
      onExportAll={handleExportAll}
      onOpenSettings={handleOpenSettings}
      onCloseMobile={handleCloseMobileLeft}
    />
  );

  const rightSidebarContent = (
    <RightSidebar
      activeNoteTitle={deferredActiveNote?.title ?? null}
      backlinks={backlinks}
      outgoingLinks={outgoingLinks}
      tags={tagIndex}
      activeTagFilter={activeTagFilter}
      onOpenNoteById={handleSelectNote}
      onOpenWikiLink={handleOpenWikiLink}
      onSelectTag={handleSelectTag}
      onCloseMobile={handleCloseMobileRight}
    />
  );

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-180">
      {/* Desktop Left Sidebar with Smooth Hardware-Accelerated Collapse */}
      <div
        aria-hidden={!vault.leftSidebarOpen}
        className={`sidebar-shell hidden h-full shrink-0 lg:block ${
          vault.leftSidebarOpen ? 'w-[264px] opacity-100' : 'pointer-events-none w-0 opacity-0'
        }`}
      >
        <div className="h-full w-[264px]">{leftSidebarContent}</div>
      </div>

      {/* Mobile Left Drawer with Symmetrical Exit */}
      {mobileLeftPresence.rendered && (
        <div
          className={`${
            mobileLeftPresence.phase === 'closing'
              ? 'animate-backdrop-exit pointer-events-none'
              : 'animate-backdrop'
          } fixed inset-0 z-40 flex lg:hidden`}
        >
          <div
            className={`${
              mobileLeftPresence.phase === 'closing'
                ? 'animate-drawer-left-exit'
                : 'animate-drawer-left'
            } h-full w-[280px] max-w-[85vw] shadow-2xl shadow-black/50`}
          >
            {leftSidebarContent}
          </div>
          <button
            type="button"
            aria-label="Dismiss file explorer"
            onClick={handleCloseMobileLeft}
            className="flex-1 bg-[var(--overlay)]"
          />
        </div>
      )}

      {/* Center Pane: Editor, Calendar View, or Interactive Graph View */}
      <div className="flex min-w-0 flex-1 flex-col">
        {graphOpen ? (
          <GraphView
            notes={deferredNotes}
            activeNoteId={vault.activeNoteId}
            themeKey={themeKey}
            onOpenNoteById={handleSelectNote}
            onOpenWikiLink={handleOpenWikiLink}
            onClose={() => setGraphOpen(false)}
          />
        ) : calendarOpen ? (
          <CalendarView
            notes={vault.notes}
            onCreateNoteForDate={handleCreateNoteForDate}
            onUpdateNoteContent={handleUpdateContent}
            onUpdateNoteTitle={handleUpdateTitle}
            onOpenNoteInEditor={handleSelectNote}
            onClose={() => setCalendarOpen(false)}
          />
        ) : (
          <EditorPane
            note={activeNote}
            notes={vault.notes}
            folders={vault.folders}
            editorMode={vault.editorMode}
            lineWidthMode={settings.lineWidthMode}
            leftSidebarOpen={vault.leftSidebarOpen}
            rightSidebarOpen={vault.rightSidebarOpen}
            graphOpen={graphOpen}
            calendarOpen={calendarOpen}
            onToggleLeftSidebar={handleToggleLeftSidebar}
            onToggleRightSidebar={handleToggleRightSidebar}
            onToggleGraph={handleToggleGraph}
            onToggleCalendar={handleToggleCalendar}
            onOpenSettings={handleOpenSettings}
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

      {/* Desktop Right Sidebar with Smooth Hardware-Accelerated Collapse */}
      <div
        aria-hidden={!vault.rightSidebarOpen}
        className={`sidebar-shell hidden h-full shrink-0 lg:block ${
          vault.rightSidebarOpen ? 'w-[272px] opacity-100' : 'pointer-events-none w-0 opacity-0'
        }`}
      >
        <div className="h-full w-[272px]">{rightSidebarContent}</div>
      </div>

      {/* Mobile Right Drawer with Symmetrical Exit */}
      {mobileRightPresence.rendered && (
        <div
          className={`${
            mobileRightPresence.phase === 'closing'
              ? 'animate-backdrop-exit pointer-events-none'
              : 'animate-backdrop'
          } fixed inset-0 z-40 flex justify-end lg:hidden`}
        >
          <button
            type="button"
            aria-label="Dismiss connections panel"
            onClick={handleCloseMobileRight}
            className="flex-1 bg-[var(--overlay)]"
          />
          <div
            className={`${
              mobileRightPresence.phase === 'closing'
                ? 'animate-drawer-right-exit'
                : 'animate-drawer-right'
            } h-full w-[280px] max-w-[85vw] shadow-2xl shadow-black/50`}
          >
            {rightSidebarContent}
          </div>
        </div>
      )}

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        vaultStats={vaultStats}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onSaveCustomTheme={handleSaveCustomTheme}
        onDeleteCustomTheme={handleDeleteCustomTheme}
        onExportZip={handleExportZip}
        onExportJson={handleExportJson}
        onExportCombinedMd={handleExportAll}
        onResetSettings={handleResetSettings}
        onResetVaultRequest={handleResetVaultRequest}
      />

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
          className="animate-toast pointer-events-none fixed bottom-5 left-1/2 z-50 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-heading)] shadow-xl shadow-black/35"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
