/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Calendar as CalendarIcon,
  Columns2,
  Download,
  File as FileIcon,
  FileText,
  FolderOpen,
  Home,
  LayoutGrid,
  Network,
  PanelLeft,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { BoardView } from './components/BoardView';
import { CalendarView } from './components/CalendarView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DocumentViewer } from './components/DocumentViewer';
import { EditorPane } from './components/EditorPane';
import { GraphView } from './components/GraphView';
import { HomeView, type FolderCoverPatch } from './components/HomeView';
import { LeftSidebar } from './components/LeftSidebar';
import { SettingsModal } from './components/SettingsModal';
import { createSeedVault, VAULT_STORAGE_KEY } from './data/seed';
import { useAnimatedPresence } from './hooks/useAnimatedPresence';
import type { AppSettings, CustomThemePalette, SaveStatus } from './types/settings';
import type {
  Board,
  CalendarEntry,
  EditorMode,
  Folder,
  Note,
  VaultFile,
  VaultState,
  WorkspaceTab,
} from './types/vault';
import {
  LAYOUT_STORAGE_KEY,
  createBoard,
  loadBoards,
  loadLayoutPreferences,
  saveBoards,
  type LayoutPreferences,
} from './utils/boards';
import {
  classifyFileKind,
  deleteBinaryFile,
  getFileExtension,
  inferMimeTypeFromExt,
  isSupportedImportFile,
  isTextNoteExtension,
  saveBinaryFile,
} from './utils/fileStore';
import { countWords, extractTags } from './utils/markdown';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  applyHardwareAccelerationToDocument,
  applySyntaxColorsToDocument,
  applyTypographyToDocument,
  loadInitialSettings,
} from './utils/settings';
import {
  clampSplitRatioForDirection,
  detectSplitDropZone,
  MIN_SPLIT_HEIGHT_PX,
  MIN_SPLIT_WIDTH_PX,
  type SplitDirection,
  type SplitDropZone,
} from './utils/splitPane';
import { applyThemeTokensToDocument, resolveThemeTokens } from './utils/themes';
import {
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
import { canMoveFolder, expandFolderPath } from './utils/folderTree';

type PendingDialog =
  | { type: 'delete-note'; note: Note }
  | { type: 'delete-file'; file: VaultFile }
  | { type: 'delete-folder'; folder: Folder }
  | { type: 'reset-vault' }
  | null;

interface PaneState {
  id: 'left' | 'right';
  tabs: WorkspaceTab[];
  activeTabId: string;
}

type WorkspaceDragItem =
  | { source: 'tab'; paneId: 'left' | 'right'; tab: WorkspaceTab; label: string }
  | { source: 'sidebar-note'; noteId: string; label: string }
  | { source: 'sidebar-file'; fileId: string; label: string };

interface DragPreviewState {
  item: WorkspaceDragItem;
  x: number;
  y: number;
  targetPaneId: 'left' | 'right' | null;
  dropZone: SplitDropZone | null;
}

const SAVE_DEBOUNCE_MS = 250;

function makeTabId(): string {
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadInitialVault(): VaultState {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return createSeedVault();
    const parsed: unknown = JSON.parse(raw);
    if (!isValidVaultState(parsed)) return createSeedVault();
    return {
      notes: parsed.notes,
      folders: parsed.folders,
      files: Array.isArray(parsed.files) ? parsed.files : [],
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
          : 'preview',
      leftSidebarOpen:
        typeof parsed.leftSidebarOpen === 'boolean' ? parsed.leftSidebarOpen : true,
      dateColors:
        parsed.dateColors && typeof parsed.dateColors === 'object' ? parsed.dateColors : {},
      calendarEntries:
        parsed.calendarEntries && typeof parsed.calendarEntries === 'object'
          ? parsed.calendarEntries
          : {},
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
  const [layout, setLayout] = useState<LayoutPreferences>(loadLayoutPreferences);
  const [boards, setBoards] = useState<Board[]>(() => {
    const existing = loadBoards();
    return existing.length > 0 ? existing : [createBoard('Main Board', null)];
  });

  // Multi-tab & split-pane workspace state
  const [leftPane, setLeftPane] = useState<PaneState>(() => {
    const firstTab: WorkspaceTab = vault.activeNoteId
      ? { id: makeTabId(), kind: 'note', noteId: vault.activeNoteId }
      : { id: makeTabId(), kind: 'home', folderId: null };
    return { id: 'left', tabs: [firstTab], activeTabId: firstTab.id };
  });
  const [rightPane, setRightPane] = useState<PaneState | null>(null);
  const [splitDirection, setSplitDirection] = useState<SplitDirection>('horizontal');
  const [activePaneId, setActivePaneId] = useState<'left' | 'right'>('left');
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const [lockedTabWidth, setLockedTabWidth] = useState<{
    paneId: 'left' | 'right';
    width: number;
  } | null>(null);
  const activeSidebarDragRef = useRef<WorkspaceDragItem | null>(null);
  const leftPaneElRef = useRef<HTMLDivElement>(null);
  const rightPaneElRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [dialog, setDialog] = useState<PendingDialog>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [draggingPaneSplit, setDraggingPaneSplit] = useState(false);

  const mobileLeftPresence = useAnimatedPresence(mobileLeftOpen, 300);

  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const vaultRef = useRef(vault);
  const boardsRef = useRef(boards);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const hasHydratedVaultRef = useRef(false);
  vaultRef.current = vault;
  boardsRef.current = boards;

  const isElectronWindows =
    typeof window !== 'undefined' &&
    Boolean(window.folioDesktop?.isDesktop) &&
    window.folioDesktop?.platform === 'win32';

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  const flushVaultSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vaultRef.current));
      saveBoards(boardsRef.current);
    } catch {
      // Storage quota fallback
    }
    setSaveStatus('saved');
  }, []);

  // Debounced auto-save for vault state
  useEffect(() => {
    if (!hasHydratedVaultRef.current) {
      hasHydratedVaultRef.current = true;
      try {
        if (!window.localStorage.getItem(VAULT_STORAGE_KEY)) {
          window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
        }
      } catch {
        // Ignore quota fallback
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
        // Ignore quota fallback
      }
      setSaveStatus('saved');
      saveTimerRef.current = null;
    }, SAVE_DEBOUNCE_MS);
  }, [vault]);

  // Persist boards automatically
  useEffect(() => {
    saveBoards(boards);
  }, [boards]);

  // Persist resizable layout preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Ignore quota fallback
    }
  }, [layout]);

  // Keep split panes clamped inside viewport on window resize
  useEffect(() => {
    const onResize = () => {
      const containerEl = workspaceRef.current;
      const totalPx =
        splitDirection === 'vertical'
          ? containerEl?.clientHeight ?? window.innerHeight
          : containerEl?.clientWidth ?? window.innerWidth;
      setLayout((prev) => {
        const nextRatio = clampSplitRatioForDirection(prev.splitPaneRatio, totalPx, splitDirection);
        if (Math.abs(nextRatio - prev.splitPaneRatio) < 0.001) return prev;
        return { ...prev, splitPaneRatio: nextRatio };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [splitDirection]);

  // Flush pending debounced save on unload
  useEffect(() => {
    const onUnload = () => {
      if (saveTimerRef.current !== null) flushVaultSave();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [flushVaultSave]);

  // Persist user settings immediately
  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota fallback
    }
  }, [settings]);

  // Apply active theme tokens + sync native Electron titleBarOverlay colors dynamically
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
    window.folioDesktop?.setTitleBarTheme?.(
      activeThemeTokens.bgHeader,
      activeThemeTokens.textPrimary
    );
  }, [activeThemeTokens]);

  useEffect(() => {
    applyTypographyToDocument(settings);
  }, [settings]);

  useEffect(() => {
    applySyntaxColorsToDocument(settings, activeThemeTokens.isDark);
  }, [settings, activeThemeTokens.isDark]);

  useEffect(() => {
    applyHardwareAccelerationToDocument(settings.hardwareAcceleration);
    window.folioDesktop?.setHardwareAcceleration?.(settings.hardwareAcceleration);
  }, [settings.hardwareAcceleration]);

  // Smart minimize / idle power saving: pause non-essential animations when tab/window is hidden
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.appHidden = document.hidden ? 'true' : 'false';
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  const themeKey = useMemo(
    () => `${settings.activeThemeId}:${activeThemeTokens.bgCanvas}:${activeThemeTokens.accent}`,
    [settings.activeThemeId, activeThemeTokens.bgCanvas, activeThemeTokens.accent]
  );

  // Determine active pane & active tab
  const focusedPane = activePaneId === 'right' && rightPane ? rightPane : leftPane;
  const focusedTab =
    focusedPane.tabs.find((t) => t.id === focusedPane.activeTabId) ?? focusedPane.tabs[0];

  const activeNoteIdForSidebar =
    focusedTab?.kind === 'note' ? focusedTab.noteId ?? vault.activeNoteId : vault.activeNoteId;

  const updatePane = useCallback(
    (paneId: 'left' | 'right', updater: (prev: PaneState) => PaneState) => {
      if (paneId === 'left') {
        setLeftPane((prev) => updater(prev));
      } else {
        setRightPane((prev) => (prev ? updater(prev) : prev));
      }
    },
    []
  );

  const openTabInPane = useCallback(
    (
      paneId: 'left' | 'right',
      target: Omit<WorkspaceTab, 'id'>,
      forceNewTab = false,
      allowDuplicate = false
    ) => {
      const targetPaneId = paneId === 'right' && !rightPane ? 'left' : paneId;
      updatePane(targetPaneId, (pane) => {
        if (!allowDuplicate) {
          // Reuse existing matching tab if already open
          const existing = pane.tabs.find((t) => {
            if (t.kind !== target.kind) return false;
            if (t.kind === 'note') return t.noteId === target.noteId;
            if (t.kind === 'board') return t.boardId === target.boardId;
            if (t.kind === 'file') return t.fileId === target.fileId;
            return true;
          });
          if (existing) {
            return { ...pane, activeTabId: existing.id };
          }
        }
        if (forceNewTab || allowDuplicate || pane.tabs.length === 0) {
          const newTab: WorkspaceTab = { id: makeTabId(), ...target };
          return { ...pane, tabs: [...pane.tabs, newTab], activeTabId: newTab.id };
        }
        // Replace active tab cleanly
        return {
          ...pane,
          tabs: pane.tabs.map((t) =>
            t.id === pane.activeTabId ? { id: t.id, ...target } : t
          ),
        };
      });
      setActivePaneId(targetPaneId);
      if (target.kind === 'note' && target.noteId) {
        setVault((prev) => ({ ...prev, activeNoteId: target.noteId! }));
      }
    },
    [rightPane, updatePane]
  );

  const handleCloseTab = useCallback(
    (paneId: 'left' | 'right', tabId: string) => {
      if (paneId === 'right') {
        setRightPane((prev) => {
          if (!prev) return null;
          const nextTabs = prev.tabs.filter((t) => t.id !== tabId);
          if (nextTabs.length === 0) {
            setActivePaneId('left');
            return null;
          }
          const nextActive =
            prev.activeTabId === tabId
              ? nextTabs[Math.max(0, nextTabs.length - 1)].id
              : prev.activeTabId;
          return { ...prev, tabs: nextTabs, activeTabId: nextActive };
        });
        return;
      }

      if (rightPane) {
        const remainingLeft = leftPane.tabs.filter((t) => t.id !== tabId);
        if (remainingLeft.length === 0) {
          // Collapse split cleanly: promote right pane back into primary left pane
          setLeftPane({ ...rightPane, id: 'left' });
          setRightPane(null);
          setActivePaneId('left');
          return;
        }
        const nextActive =
          leftPane.activeTabId === tabId
            ? remainingLeft[Math.max(0, remainingLeft.length - 1)].id
            : leftPane.activeTabId;
        setLeftPane({ ...leftPane, tabs: remainingLeft, activeTabId: nextActive });
        return;
      }

      setLeftPane((prev) => {
        const nextTabs = prev.tabs.filter((t) => t.id !== tabId);
        if (nextTabs.length === 0) {
          const homeTab: WorkspaceTab = { id: makeTabId(), kind: 'home', folderId: null };
          return { ...prev, tabs: [homeTab], activeTabId: homeTab.id };
        }
        const nextActive =
          prev.activeTabId === tabId
            ? nextTabs[Math.max(0, nextTabs.length - 1)].id
            : prev.activeTabId;
        return { ...prev, tabs: nextTabs, activeTabId: nextActive };
      });
    },
    [leftPane, rightPane]
  );

  const handleToggleSplitPane = useCallback(() => {
    if (rightPane) {
      setRightPane(null);
      setActivePaneId('left');
      return;
    }
    const newTab: WorkspaceTab =
      focusedTab?.kind === 'note'
        ? { id: makeTabId(), kind: 'graph' }
        : vault.activeNoteId
          ? { id: makeTabId(), kind: 'note', noteId: vault.activeNoteId }
          : { id: makeTabId(), kind: 'home', folderId: null };
    setSplitDirection('horizontal');
    setRightPane({ id: 'right', tabs: [newTab], activeTabId: newTab.id });
    setActivePaneId('right');
  }, [focusedTab, rightPane, vault.activeNoteId]);

  const executeWorkspaceDrop = useCallback(
    (item: WorkspaceDragItem, targetPaneId: 'left' | 'right', zone: SplitDropZone) => {
      const makeTabFromItem = (): WorkspaceTab => {
        if (item.source === 'tab') return item.tab;
        if (item.source === 'sidebar-file') {
          return { id: makeTabId(), kind: 'file', fileId: item.fileId };
        }
        return { id: makeTabId(), kind: 'note', noteId: item.noteId };
      };

      const incomingTab = makeTabFromItem();

      // Re-parent tab into existing pane when dropped in center
      if (zone === 'center') {
        if (item.source === 'tab') {
          if (item.paneId === targetPaneId) return;
          const sourcePane = item.paneId === 'left' ? leftPane : rightPane;
          const targetPane = targetPaneId === 'left' ? leftPane : rightPane;
          if (!sourcePane || !targetPane) return;

          const remainingSource = sourcePane.tabs.filter((t) => t.id !== incomingTab.id);
          const nextTargetTabs = targetPane.tabs.some((t) => t.id === incomingTab.id)
            ? targetPane.tabs
            : [...targetPane.tabs, incomingTab];

          if (remainingSource.length === 0) {
            // Auto-collapse split pane when its last tab is dragged back
            setLeftPane({ id: 'left', tabs: nextTargetTabs, activeTabId: incomingTab.id });
            setRightPane(null);
            setActivePaneId('left');
          } else {
            const nextSourceActive =
              sourcePane.activeTabId === incomingTab.id
                ? remainingSource[Math.max(0, remainingSource.length - 1)].id
                : sourcePane.activeTabId;
            if (item.paneId === 'left') {
              setLeftPane({ ...sourcePane, tabs: remainingSource, activeTabId: nextSourceActive });
              setRightPane({ ...targetPane, tabs: nextTargetTabs, activeTabId: incomingTab.id });
            } else {
              setRightPane({ ...sourcePane, tabs: remainingSource, activeTabId: nextSourceActive });
              setLeftPane({ ...targetPane, tabs: nextTargetTabs, activeTabId: incomingTab.id });
            }
            setActivePaneId(targetPaneId);
          }
          return;
        }

        if (item.source === 'sidebar-file') {
          openTabInPane(targetPaneId, { kind: 'file', fileId: item.fileId }, true);
        } else {
          openTabInPane(targetPaneId, { kind: 'note', noteId: item.noteId }, true);
        }
        return;
      }

      // Edge drop: Left / Right / Top / Bottom creates or updates split pane
      const nextDirection: SplitDirection =
        zone === 'top' || zone === 'bottom' ? 'vertical' : 'horizontal';
      const placeFirst = zone === 'left' || zone === 'top';
      setSplitDirection(nextDirection);
      setLayout((prev) => ({ ...prev, splitPaneRatio: 0.5 }));

      if (item.source === 'tab') {
        if (!rightPane && leftPane.tabs.length <= 1) {
          // Single tab cannot be split from itself — keep clean single pane
          return;
        }
        const sourcePane = item.paneId === 'left' ? leftPane : rightPane;
        if (!sourcePane) return;

        // Moving a tab to an edge splits it out into the target edge side
        const remaining = sourcePane.tabs.filter((t) => t.id !== incomingTab.id);
        const newSplitPane: PaneState = {
          id: placeFirst ? 'left' : 'right',
          tabs: [incomingTab],
          activeTabId: incomingTab.id,
        };

        if (!rightPane) {
          const otherPane: PaneState = {
            id: placeFirst ? 'right' : 'left',
            tabs: remaining,
            activeTabId:
              sourcePane.activeTabId === incomingTab.id
                ? remaining[Math.max(0, remaining.length - 1)].id
                : sourcePane.activeTabId,
          };
          if (placeFirst) {
            setLeftPane(newSplitPane);
            setRightPane(otherPane);
            setActivePaneId('left');
          } else {
            setLeftPane(otherPane);
            setRightPane(newSplitPane);
            setActivePaneId('right');
          }
          return;
        }

        // Already split: re-orient and place dropped tab on the chosen side
        const otherPane = item.paneId === 'left' ? rightPane : leftPane;
        const keptTabs = remaining.length > 0 ? [...otherPane.tabs, ...remaining] : otherPane.tabs;
        const consolidated: PaneState = {
          id: placeFirst ? 'right' : 'left',
          tabs: keptTabs,
          activeTabId: otherPane.activeTabId,
        };
        if (placeFirst) {
          setLeftPane(newSplitPane);
          setRightPane(consolidated);
          setActivePaneId('left');
        } else {
          setLeftPane(consolidated);
          setRightPane(newSplitPane);
          setActivePaneId('right');
        }
        return;
      }

      // Sidebar note / file dropped on an edge zone
      const existingPane: PaneState = {
        id: placeFirst ? 'right' : 'left',
        tabs: rightPane ? (targetPaneId === 'left' ? leftPane.tabs : rightPane.tabs) : leftPane.tabs,
        activeTabId: rightPane
          ? targetPaneId === 'left'
            ? leftPane.activeTabId
            : rightPane.activeTabId
          : leftPane.activeTabId,
      };
      const droppedPane: PaneState = {
        id: placeFirst ? 'left' : 'right',
        tabs: [incomingTab],
        activeTabId: incomingTab.id,
      };
      if (!rightPane) {
        if (placeFirst) {
          setLeftPane(droppedPane);
          setRightPane(existingPane);
          setActivePaneId('left');
        } else {
          setLeftPane(existingPane);
          setRightPane(droppedPane);
          setActivePaneId('right');
        }
      } else {
        const targetState = targetPaneId === 'left' ? leftPane : rightPane;
        const already = targetState.tabs.find((t) =>
          incomingTab.kind === 'note'
            ? t.kind === 'note' && t.noteId === incomingTab.noteId
            : t.kind === 'file' && t.fileId === incomingTab.fileId
        );
        const updatedTarget: PaneState = already
          ? { ...targetState, activeTabId: already.id }
          : { ...targetState, tabs: [...targetState.tabs, incomingTab], activeTabId: incomingTab.id };
        if (targetPaneId === 'left') {
          setLeftPane(updatedTarget);
        } else {
          setRightPane(updatedTarget);
        }
        setActivePaneId(targetPaneId);
      }
      if (incomingTab.kind === 'note' && incomingTab.noteId) {
        setVault((prev) => ({ ...prev, activeNoteId: incomingTab.noteId! }));
      }
    },
    [leftPane, rightPane, openTabInPane]
  );

  const hitTestWorkspacePane = useCallback(
    (clientX: number, clientY: number): { paneId: 'left' | 'right' | null; zone: SplitDropZone | null } => {
      const candidates: Array<{ id: 'left' | 'right'; el: HTMLDivElement | null }> = [
        { id: 'left', el: leftPaneElRef.current },
        ...(rightPane ? [{ id: 'right' as const, el: rightPaneElRef.current }] : []),
      ];
      for (const c of candidates) {
        if (!c.el) continue;
        const r = c.el.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          const relX = (clientX - r.left) / Math.max(1, r.width);
          const relY = (clientY - r.top) / Math.max(1, r.height);
          return { paneId: c.id, zone: detectSplitDropZone(relX, relY) };
        }
      }
      return { paneId: null, zone: null };
    },
    [rightPane]
  );

  const startTabPointerDrag = useCallback(
    (
      e: ReactPointerEvent<HTMLDivElement>,
      paneId: 'left' | 'right',
      tab: WorkspaceTab,
      label: string
    ) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button')) return;
      const startX = e.clientX;
      const startY = e.clientY;
      let started = false;
      const item: WorkspaceDragItem = { source: 'tab', paneId, tab, label };

      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!started) {
          if (dist < 6) return;
          started = true;
        }
        const hit = hitTestWorkspacePane(ev.clientX, ev.clientY);
        setDragPreview({
          item,
          x: ev.clientX,
          y: ev.clientY,
          targetPaneId: hit.paneId,
          dropZone: hit.zone,
        });
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!started) return;
        const hit = hitTestWorkspacePane(ev.clientX, ev.clientY);
        setDragPreview(null);
        if (hit.paneId && hit.zone) {
          executeWorkspaceDrop(item, hit.paneId, hit.zone);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [executeWorkspaceDrop, hitTestWorkspacePane]
  );

  // Precompute tags per note
  const noteTagsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const note of vault.notes) {
      map.set(note.id, extractTags(note.content));
    }
    return map;
  }, [vault.notes]);

  const deferredNotes = useDeferredValue(vault.notes);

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

  const handleAddCustomDictionaryWord = useCallback(
    (word: string) => {
      const clean = word.trim().toLowerCase();
      if (!clean) return;
      setSettings((prev) => ({
        ...prev,
        customDictionary: prev.customDictionary.includes(clean)
          ? prev.customDictionary
          : [...prev.customDictionary, clean],
      }));
      showToast(`Added "${word}" to dictionary`);
    },
    [showToast]
  );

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
    (folderId: string | null = null, explicitTitle?: string, forceNewTab = false) => {
      const now = Date.now();
      const noteId = createId('note');
      let createdTitle = '';
      setVault((prev) => {
        const title = explicitTitle?.trim()
          ? generateUniqueTitle(prev.notes, explicitTitle.trim())
          : generateUniqueTitle(prev.notes, 'Untitled');
        createdTitle = title;
        const newNote: Note = {
          id: noteId,
          title,
          content: `# ${title}\n\n`,
          folderId,
          createdAt: now,
          updatedAt: now,
        };
        const expandedFolderIds = expandFolderPath(prev.expandedFolderIds, prev.folders, folderId);
        return {
          ...prev,
          notes: [newNote, ...prev.notes],
          activeNoteId: noteId,
          expandedFolderIds,
          editorMode: 'preview',
        };
      });
      openTabInPane(activePaneId, { kind: 'note', noteId }, forceNewTab);
      setMobileLeftOpen(false);
      if (createdTitle) showToast(`Created "${createdTitle}"`);
    },
    [activePaneId, openTabInPane, showToast]
  );

  const handleCreateFolder = useCallback(
    (name: string, parentId: string | null = null): Folder => {
      const trimmed = name.trim() || 'New Folder';
      const folder: Folder = {
        id: createId('folder'),
        name: trimmed,
        parentId,
        color: '#71717a',
        createdAt: Date.now(),
      };
      setVault((prev) => {
        const nextFolders = [...prev.folders, folder];
        return {
          ...prev,
          folders: nextFolders,
          expandedFolderIds: expandFolderPath(prev.expandedFolderIds, nextFolders, folder.id),
        };
      });
      showToast(`Created folder "${trimmed}"`);
      return folder;
    },
    [showToast]
  );

  const handleMoveFolder = useCallback(
    (folderId: string, targetParentId: string | null) => {
      setVault((prev) => {
        const folder = prev.folders.find((f) => f.id === folderId);
        if (!folder) return prev;
        if ((folder.parentId ?? null) === targetParentId) return prev;
        if (!canMoveFolder(prev.folders, folderId, targetParentId)) {
          showToast('Cannot move a folder into itself or a subfolder.');
          return prev;
        }
        const nextFolders = prev.folders.map((f) =>
          f.id === folderId ? { ...f, parentId: targetParentId } : f
        );
        return {
          ...prev,
          folders: nextFolders,
          expandedFolderIds: expandFolderPath(prev.expandedFolderIds, nextFolders, targetParentId),
        };
      });
    },
    [showToast]
  );

  const handleRenameFolder = useCallback((folderId: string, name: string) => {
    setVault((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => (f.id === folderId ? { ...f, name } : f)),
    }));
  }, []);

  const handleUpdateFolderColor = useCallback((folderId: string, color: string) => {
    setVault((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => (f.id === folderId ? { ...f, color } : f)),
    }));
  }, []);

  const handleTogglePinFolder = useCallback(
    (folderId: string) => {
      let nextPinned = false;
      let folderName = '';
      setVault((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => {
          if (f.id !== folderId) return f;
          nextPinned = !f.pinned;
          folderName = f.name;
          return { ...f, pinned: nextPinned };
        }),
      }));
      if (folderName) {
        showToast(nextPinned ? `Pinned "${folderName}"` : `Unpinned "${folderName}"`);
      }
    },
    [showToast]
  );

  const handleSearchInSidebar = useCallback((query: string) => {
    setVault((prev) => ({ ...prev, leftSidebarOpen: true }));
    if (query) {
      setSearchQuery(query);
    }
    setActiveTagFilter(null);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, []);

  const handleUpdateFolderCover = useCallback(
    (folderId: string, cover: FolderCoverPatch | null) => {
      const existing = vaultRef.current.folders.find((f) => f.id === folderId);
      const oldCoverFileId = existing?.coverFileId;
      if (oldCoverFileId && oldCoverFileId !== cover?.coverFileId) {
        void deleteBinaryFile(oldCoverFileId);
      }
      setVault((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => {
          if (f.id !== folderId) return f;
          if (!cover) {
            return {
              ...f,
              coverImage: undefined,
              coverFileId: undefined,
              coverImageName: undefined,
            };
          }
          return {
            ...f,
            coverImage: cover.coverImage,
            coverFileId: cover.coverFileId,
            coverImageName: cover.coverImageName,
          };
        }),
      }));
    },
    []
  );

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

  const handleCollapseAllFolders = useCallback(() => {
    setVault((prev) =>
      prev.expandedFolderIds.length === 0 ? prev : { ...prev, expandedFolderIds: [] }
    );
  }, []);

  const handleExpandAllFolders = useCallback(() => {
    setVault((prev) => {
      const allIds = prev.folders.map((f) => f.id);
      if (allIds.length === 0) return prev;
      return { ...prev, expandedFolderIds: allIds };
    });
  }, []);

  const handleSelectNote = useCallback(
    (noteId: string, openInNewTab = false) => {
      openTabInPane(activePaneId, { kind: 'note', noteId }, openInNewTab);
    },
    [activePaneId, openTabInPane]
  );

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
        openTabInPane(activePaneId, { kind: 'note', noteId: existing.id });
        return;
      }
      handleCreateNote(null, trimmed);
    },
    [activePaneId, handleCreateNote, openTabInPane]
  );

  const handleMoveNoteToFolder = useCallback((noteId: string, folderId: string | null) => {
    setVault((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, folderId, updatedAt: Date.now() } : n
      ),
      expandedFolderIds: expandFolderPath(prev.expandedFolderIds, prev.folders, folderId),
    }));
  }, []);

  const handleSelectFile = useCallback(
    (fileId: string, openInNewTab = false) => {
      openTabInPane(activePaneId, { kind: 'file', fileId }, openInNewTab);
    },
    [activePaneId, openTabInPane]
  );

  const handleMoveFileToFolder = useCallback((fileId: string, folderId: string | null) => {
    setVault((prev) => ({
      ...prev,
      files: (prev.files ?? []).map((f) => (f.id === fileId ? { ...f, folderId } : f)),
      expandedFolderIds: expandFolderPath(prev.expandedFolderIds, prev.folders, folderId),
    }));
  }, []);

  const handleImportFiles = useCallback(
    async (fileList: FileList | File[], folderId: string | null = null) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      let importedNotesCount = 0;
      let importedDocsCount = 0;
      let skippedCount = 0;
      let lastNoteId: string | null = null;
      let lastFileId: string | null = null;
      const newNotes: Note[] = [];
      const newFiles: VaultFile[] = [];

      for (const file of incoming) {
        if (!isSupportedImportFile(file.name)) {
          skippedCount += 1;
          continue;
        }
        const ext = getFileExtension(file.name);
        if (isTextNoteExtension(ext)) {
          try {
            const text = await file.text();
            const baseTitle = file.name.replace(/\.[^.]+$/, '').trim() || 'Imported Note';
            const title = generateUniqueTitle(
              [...vaultRef.current.notes, ...newNotes],
              baseTitle
            );
            const now = Date.now();
            const note: Note = {
              id: createId('note'),
              title,
              content: text,
              folderId,
              createdAt: now,
              updatedAt: now,
            };
            newNotes.push(note);
            lastNoteId = note.id;
            importedNotesCount += 1;
          } catch {
            skippedCount += 1;
          }
          continue;
        }

        try {
          const id = createId('file');
          const mimeType = inferMimeTypeFromExt(ext, file.type);
          const bytes = new Uint8Array(await file.arrayBuffer());
          const saved = await saveBinaryFile(id, file.name, bytes, mimeType);
          if (!saved) {
            skippedCount += 1;
            showToast(`Could not save "${file.name}" to local storage.`);
            continue;
          }
          const now = Date.now();
          const entry: VaultFile = {
            id,
            name: file.name,
            ext: ext || 'bin',
            kind: classifyFileKind(ext, mimeType),
            mimeType,
            size: file.size,
            folderId,
            storageKey: id,
            createdAt: now,
            updatedAt: now,
          };
          newFiles.push(entry);
          lastFileId = entry.id;
          importedDocsCount += 1;
        } catch {
          skippedCount += 1;
        }
      }

      if (newNotes.length > 0 || newFiles.length > 0) {
        setVault((prev) => ({
          ...prev,
          notes: newNotes.length > 0 ? [...newNotes, ...prev.notes] : prev.notes,
          files: newFiles.length > 0 ? [...newFiles, ...(prev.files ?? [])] : prev.files ?? [],
          expandedFolderIds: expandFolderPath(prev.expandedFolderIds, prev.folders, folderId),
        }));
        if (lastFileId) {
          openTabInPane(activePaneId, { kind: 'file', fileId: lastFileId }, true);
        } else if (lastNoteId) {
          openTabInPane(activePaneId, { kind: 'note', noteId: lastNoteId }, true);
        }
      }

      const totalImported = importedNotesCount + importedDocsCount;
      if (totalImported > 0) {
        const suffix = skippedCount > 0 ? ` (${skippedCount} unsupported skipped)` : '';
        showToast(
          `Imported ${totalImported} ${totalImported === 1 ? 'item' : 'items'}${suffix}`
        );
      } else if (skippedCount > 0) {
        showToast('Unsupported file type. Drop PDF, DOCX, XLSX, CSV, PPTX, TXT, MD, or images.');
      }
    },
    [activePaneId, openTabInPane, showToast]
  );

  const handleConvertDocxToMarkdown = useCallback(
    (sourceName: string, markdown: string, folderId: string | null) => {
      const baseTitle = sourceName.replace(/\.[^.]+$/, '').trim() || 'Converted Document';
      let createdId = '';
      setVault((prev) => {
        const title = generateUniqueTitle(prev.notes, baseTitle);
        const now = Date.now();
        const note: Note = {
          id: createId('note'),
          title,
          content: markdown,
          folderId,
          createdAt: now,
          updatedAt: now,
        };
        createdId = note.id;
        return {
          ...prev,
          notes: [note, ...prev.notes],
          activeNoteId: note.id,
        };
      });
      if (createdId) {
        openTabInPane(activePaneId, { kind: 'note', noteId: createdId }, true);
        showToast(`Converted "${sourceName}" to Markdown note`);
      }
    },
    [activePaneId, openTabInPane, showToast]
  );

  const handleSetDateColor = useCallback((dateKey: string, colorHex: string | null) => {
    setVault((prev) => {
      const nextColors = { ...(prev.dateColors ?? {}) };
      if (!colorHex) {
        delete nextColors[dateKey];
      } else {
        nextColors[dateKey] = colorHex;
      }
      return { ...prev, dateColors: nextColors };
    });
  }, []);

  const handleCreateCalendarEntry = useCallback(
    (dateKey: string): CalendarEntry => {
      const now = Date.now();
      const entry: CalendarEntry = {
        id: createId('cal'),
        dateKey,
        title: dateKey,
        content: '',
        createdAt: now,
        updatedAt: now,
      };
      setVault((prev) => {
        const nextMap = { ...(prev.calendarEntries ?? {}) };
        nextMap[dateKey] = [...(nextMap[dateKey] ?? []), entry];
        return { ...prev, calendarEntries: nextMap };
      });
      showToast(`Added entry for ${dateKey}`);
      return entry;
    },
    [showToast]
  );

  const handleUpdateCalendarEntry = useCallback(
    (dateKey: string, entryId: string, patch: { title?: string; content?: string }) => {
      const now = Date.now();
      setVault((prev) => {
        const list = prev.calendarEntries?.[dateKey] ?? [];
        const updatedList = list.map((item) =>
          item.id === entryId ? { ...item, ...patch, updatedAt: now } : item
        );
        const promotedId = list.find((item) => item.id === entryId)?.promotedNoteId;
        const nextNotes = promotedId
          ? prev.notes.map((n) =>
              n.id === promotedId
                ? {
                    ...n,
                    ...(patch.title !== undefined ? { title: patch.title } : {}),
                    ...(patch.content !== undefined ? { content: patch.content } : {}),
                    updatedAt: now,
                  }
                : n
            )
          : prev.notes;
        return {
          ...prev,
          notes: nextNotes,
          calendarEntries: {
            ...(prev.calendarEntries ?? {}),
            [dateKey]: updatedList,
          },
        };
      });
    },
    []
  );

  const handleDeleteCalendarEntry = useCallback(
    (dateKey: string, entryId: string) => {
      setVault((prev) => {
        const nextMap = { ...(prev.calendarEntries ?? {}) };
        const filtered = (nextMap[dateKey] ?? []).filter((item) => item.id !== entryId);
        if (filtered.length > 0) {
          nextMap[dateKey] = filtered;
        } else {
          delete nextMap[dateKey];
        }
        return { ...prev, calendarEntries: nextMap };
      });
      showToast('Removed calendar entry');
    },
    [showToast]
  );

  const handlePromoteCalendarEntry = useCallback(
    (entry: CalendarEntry) => {
      const current = vaultRef.current;
      const latestEntry =
        current.calendarEntries?.[entry.dateKey]?.find((item) => item.id === entry.id) ?? entry;

      if (
        latestEntry.promotedNoteId &&
        current.notes.some((n) => n.id === latestEntry.promotedNoteId)
      ) {
        openTabInPane(activePaneId, { kind: 'note', noteId: latestEntry.promotedNoteId }, true);
        return;
      }

      const now = Date.now();
      const noteId = createId('note');
      const rawTitle = latestEntry.title.trim() || latestEntry.dateKey;
      const title = generateUniqueTitle(current.notes, rawTitle);
      const bodyContent = latestEntry.content.trim()
        ? latestEntry.content
        : `# ${title}\n\n#daily\n\n`;
      const promotedNote: Note = {
        id: noteId,
        title,
        content: bodyContent,
        folderId: null,
        dateKey: latestEntry.dateKey,
        createdAt: now,
        updatedAt: now,
      };

      setVault((prev) => {
        const list = prev.calendarEntries?.[latestEntry.dateKey] ?? [];
        return {
          ...prev,
          notes: [promotedNote, ...prev.notes],
          activeNoteId: noteId,
          calendarEntries: {
            ...(prev.calendarEntries ?? {}),
            [latestEntry.dateKey]: list.map((item) =>
              item.id === latestEntry.id ? { ...item, promotedNoteId: noteId, updatedAt: now } : item
            ),
          },
        };
      });
      openTabInPane(activePaneId, { kind: 'note', noteId }, true);
      showToast(`Opened "${title}" in editor`);
    },
    [activePaneId, openTabInPane, showToast]
  );

  const handleCreateBoard = useCallback(
    (folderId: string | null = null) => {
      const created = createBoard(`Board ${boardsRef.current.length + 1}`, folderId);
      setBoards((prev) => [...prev, created]);
      if (folderId) {
        setVault((prev) => {
          const nextExpanded = expandFolderPath(prev.expandedFolderIds, prev.folders, folderId);
          return nextExpanded === prev.expandedFolderIds
            ? prev
            : { ...prev, expandedFolderIds: nextExpanded };
        });
      }
      openTabInPane(activePaneId, { kind: 'board', boardId: created.id }, true);
      showToast(`Created "${created.title}"`);
    },
    [activePaneId, openTabInPane, showToast]
  );

  const handleUpdateBoard = useCallback((updated: Board) => {
    setBoards((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  const handleDeleteBoard = useCallback(
    (boardId: string) => {
      setBoards((prev) => {
        if (prev.length <= 1) return prev;
        const remaining = prev.filter((b) => b.id !== boardId);
        const fallback = remaining[0];
        if (fallback) {
          setLeftPane((p) => ({
            ...p,
            tabs: p.tabs.map((t) => (t.boardId === boardId ? { ...t, boardId: fallback.id } : t)),
          }));
        }
        return remaining;
      });
      showToast('Deleted board');
    },
    [showToast]
  );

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
    setVault((prev) => ({ ...prev, editorMode: mode }));
  }, []);

  const handleToggleLeftSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setMobileLeftOpen((prev) => !prev);
    } else {
      setVault((prev) => ({ ...prev, leftSidebarOpen: !prev.leftSidebarOpen }));
    }
  }, []);

  const handleFocusSearch = useCallback(() => {
    if (window.innerWidth < 1024) {
      setMobileLeftOpen(true);
    } else {
      setVault((prev) => ({ ...prev, leftSidebarOpen: true }));
    }
    window.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 60);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setMobileLeftOpen(false);
    setSettingsOpen(true);
  }, []);

  const handleExportCurrent = useCallback(() => {
    const current = vaultRef.current.notes.find((n) => n.id === activeNoteIdForSidebar);
    if (!current) return;
    const filename = `${sanitizeFilename(current.title)}.md`;
    void saveMarkdownFile(filename, current.content).then((result) => {
      if (result.saved) showToast(`Exported ${result.filename}`);
    });
  }, [activeNoteIdForSidebar, showToast]);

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
        dateColors: current.dateColors ?? {},
        boards: boardsRef.current,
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

  const handleDeleteFileRequest = useCallback((file: VaultFile) => {
    setDialog({ type: 'delete-file', file });
  }, []);

  const handleDeleteFolderRequest = useCallback((folder: Folder) => {
    setDialog({ type: 'delete-folder', folder });
  }, []);

  const handleResetVaultRequest = useCallback(() => {
    setDialog({ type: 'reset-vault' });
  }, []);

  const handleDeleteFolderDirect = useCallback(
    (folderId: string) => {
      const f = vaultRef.current.folders.find((item) => item.id === folderId);
      if (f) setDialog({ type: 'delete-folder', folder: f });
    },
    []
  );

  const confirmDialogAction = useCallback(() => {
    if (!dialog) return;
    if (dialog.type === 'delete-note') {
      const targetId = dialog.note.id;
      const targetTitle = dialog.note.title;
      setVault((prev) => {
        const remaining = prev.notes.filter((n) => n.id !== targetId);
        const nextActive =
          prev.activeNoteId === targetId ? remaining[0]?.id ?? null : prev.activeNoteId;
        return { ...prev, notes: remaining, activeNoteId: nextActive };
      });
      const stripNoteTab = (p: PaneState): PaneState => {
        const remaining = p.tabs.filter((t) => !(t.kind === 'note' && t.noteId === targetId));
        if (remaining.length === 0) {
          const homeTab: WorkspaceTab = { id: makeTabId(), kind: 'home', folderId: null };
          return { ...p, tabs: [homeTab], activeTabId: homeTab.id };
        }
        return {
          ...p,
          tabs: remaining,
          activeTabId: remaining.some((t) => t.id === p.activeTabId)
            ? p.activeTabId
            : remaining[0].id,
        };
      };
      setLeftPane(stripNoteTab);
      setRightPane((prev) => (prev ? stripNoteTab(prev) : null));
      showToast(`Deleted "${targetTitle}"`);
    } else if (dialog.type === 'delete-file') {
      const targetId = dialog.file.id;
      const storageKey = dialog.file.storageKey;
      const targetName = dialog.file.name;
      void deleteBinaryFile(storageKey);
      setVault((prev) => ({
        ...prev,
        files: (prev.files ?? []).filter((f) => f.id !== targetId),
      }));
      const stripFileTab = (p: PaneState): PaneState => {
        const remaining = p.tabs.filter((t) => !(t.kind === 'file' && t.fileId === targetId));
        if (remaining.length === 0) {
          const homeTab: WorkspaceTab = { id: makeTabId(), kind: 'home', folderId: null };
          return { ...p, tabs: [homeTab], activeTabId: homeTab.id };
        }
        return {
          ...p,
          tabs: remaining,
          activeTabId: remaining.some((t) => t.id === p.activeTabId)
            ? p.activeTabId
            : remaining[0].id,
        };
      };
      setLeftPane(stripFileTab);
      setRightPane((prev) => (prev ? stripFileTab(prev) : null));
      showToast(`Deleted "${targetName}"`);
    } else if (dialog.type === 'delete-folder') {
      const targetIds = getDescendantFolderIds(vault.folders, dialog.folder.id);
      const folderName = dialog.folder.name;
      for (const f of vault.folders) {
        if (targetIds.has(f.id) && f.coverFileId) {
          void deleteBinaryFile(f.coverFileId);
        }
      }
      setVault((prev) => ({
        ...prev,
        folders: prev.folders.filter((f) => !targetIds.has(f.id)),
        notes: prev.notes.map((n) =>
          n.folderId && targetIds.has(n.folderId) ? { ...n, folderId: null } : n
        ),
        files: (prev.files ?? []).map((f) =>
          f.folderId && targetIds.has(f.folderId) ? { ...f, folderId: null } : f
        ),
        expandedFolderIds: prev.expandedFolderIds.filter((id) => !targetIds.has(id)),
      }));
      showToast(`Removed folder "${folderName}"`);
    } else if (dialog.type === 'reset-vault') {
      const fresh = createSeedVault();
      setVault({ ...fresh, files: [] });
      setSearchQuery('');
      setActiveTagFilter(null);
      const welcomeTab: WorkspaceTab = {
        id: makeTabId(),
        kind: 'note',
        noteId: fresh.activeNoteId ?? undefined,
      };
      setLeftPane({ id: 'left', tabs: [welcomeTab], activeTabId: welcomeTab.id });
      setRightPane(null);
      setActivePaneId('left');
      showToast('Restored clean Welcome workspace');
    }
    setDialog(null);
  }, [dialog, vault.folders, showToast]);

  // Shared shortcut dispatcher for both browser keydown and Electron IPC menu actions
  const runShortcutAction = useCallback(
    (action: string) => {
      switch (action) {
        case 'new-note':
          handleCreateNote(null);
          break;
        case 'new-tab':
          openTabInPane(activePaneId, { kind: 'home', folderId: null }, true, true);
          break;
        case 'close-tab':
          handleCloseTab(focusedPane.id, focusedPane.activeTabId);
          break;
        case 'quick-search':
          handleFocusSearch();
          break;
        case 'save':
          flushVaultSave();
          showToast('Saved');
          break;
        case 'settings':
          setSettingsOpen((prev) => !prev);
          break;
        case 'cycle-mode':
          setVault((prev) => {
            const order: EditorMode[] = ['preview', 'split', 'write'];
            const next = order[(order.indexOf(prev.editorMode) + 1) % order.length];
            return { ...prev, editorMode: next };
          });
          break;
        case 'graph':
          openTabInPane(activePaneId, { kind: 'graph' }, true);
          break;
        case 'calendar':
          openTabInPane(activePaneId, { kind: 'calendar' }, true);
          break;
        case 'toggle-sidebar':
          handleToggleLeftSidebar();
          break;
        default:
          break;
      }
    },
    [
      activePaneId,
      flushVaultSave,
      focusedPane.activeTabId,
      focusedPane.id,
      handleCloseTab,
      handleCreateNote,
      handleFocusSearch,
      handleToggleLeftSidebar,
      openTabInPane,
      showToast,
    ]
  );

  // Subscribe to Electron menu shortcuts
  useEffect(() => {
    const off = window.folioDesktop?.onShortcut?.((action) => runShortcutAction(action));
    return () => off?.();
  }, [runShortcutAction]);

  // Global browser keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === ',') {
        e.preventDefault();
        runShortcutAction('settings');
        return;
      }
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        runShortcutAction('new-note');
        return;
      }
      if (mod && e.key.toLowerCase() === 't') {
        e.preventDefault();
        runShortcutAction('new-tab');
        return;
      }
      if (mod && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        runShortcutAction('close-tab');
        return;
      }
      if (mod && e.key === 'Tab') {
        e.preventDefault();
        updatePane(focusedPane.id, (pane) => {
          if (pane.tabs.length <= 1) return pane;
          const idx = pane.tabs.findIndex((t) => t.id === pane.activeTabId);
          const next = pane.tabs[(idx + (e.shiftKey ? -1 : 1) + pane.tabs.length) % pane.tabs.length];
          return { ...pane, activeTabId: next.id };
        });
        return;
      }
      if (mod && (e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'o')) {
        e.preventDefault();
        runShortcutAction('quick-search');
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        runShortcutAction('save');
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        runShortcutAction('cycle-mode');
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        runShortcutAction('calendar');
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        runShortcutAction('graph');
        return;
      }
      if (mod && e.key === '\\') {
        e.preventDefault();
        runShortcutAction('toggle-sidebar');
        return;
      }
      if (e.key === 'Escape') {
        if (dialog) setDialog(null);
        else if (settingsOpen) setSettingsOpen(false);
        else if (mobileLeftOpen) {
          setMobileLeftOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    dialog,
    focusedPane.id,
    mobileLeftOpen,
    runShortcutAction,
    settingsOpen,
    updatePane,
  ]);

  // Drag handler for boundary-enforced split-pane resizing (left explorer is fixed at 260px)

  const startSplitPaneResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingPaneSplit(true);
    const rect = workspaceRef.current?.getBoundingClientRect();
    if (!rect) return;
    const onMove = (ev: PointerEvent) => {
      if (splitDirection === 'vertical') {
        const ratio = (ev.clientY - rect.top) / Math.max(1, rect.height);
        setLayout((prev) => ({
          ...prev,
          splitPaneRatio: clampSplitRatioForDirection(ratio, rect.height, 'vertical'),
        }));
      } else {
        const ratio = (ev.clientX - rect.left) / Math.max(1, rect.width);
        setLayout((prev) => ({
          ...prev,
          splitPaneRatio: clampSplitRatioForDirection(ratio, rect.width, 'horizontal'),
        }));
      }
    };
    const onUp = () => {
      setDraggingPaneSplit(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const getTabLabel = (tab: WorkspaceTab): string => {
    if (tab.kind === 'home') return 'Home';
    if (tab.kind === 'calendar') return 'Calendar';
    if (tab.kind === 'graph') return 'Graph';
    if (tab.kind === 'board') {
      return boards.find((b) => b.id === tab.boardId)?.title ?? 'Board';
    }
    if (tab.kind === 'file') {
      return (vault.files ?? []).find((f) => f.id === tab.fileId)?.name ?? 'Document';
    }
    return vault.notes.find((n) => n.id === tab.noteId)?.title ?? 'Note';
  };

  const renderTabIcon = (kind: WorkspaceTab['kind']) => {
    switch (kind) {
      case 'home':
        return <Home className="h-3 w-3 shrink-0" />;
      case 'calendar':
        return <CalendarIcon className="h-3 w-3 shrink-0" />;
      case 'graph':
        return <Network className="h-3 w-3 shrink-0" />;
      case 'board':
        return <LayoutGrid className="h-3 w-3 shrink-0" />;
      case 'file':
        return <FileIcon className="h-3 w-3 shrink-0" />;
      default:
        return <FileText className="h-3 w-3 shrink-0" />;
    }
  };

  const renderPaneContent = (pane: PaneState, tab: WorkspaceTab) => {
    if (tab.kind === 'home') {
      return (
        <HomeView
          folders={vault.folders}
          notes={vault.notes}
          boards={boards}
          files={vault.files ?? []}
          activeFolderId={tab.folderId ?? null}
          onSelectFolder={(folderId) =>
            updatePane(pane.id, (p) => ({
              ...p,
              tabs: p.tabs.map((t) => (t.id === tab.id ? { ...t, folderId } : t)),
            }))
          }
          onCreateFolder={(name, parentId = null) => handleCreateFolder(name, parentId)}
          onMoveFolder={handleMoveFolder}
          onRenameFolder={handleRenameFolder}
          onUpdateFolderColor={handleUpdateFolderColor}
          onUpdateFolderCover={handleUpdateFolderCover}
          onTogglePinFolder={handleTogglePinFolder}
          onDeleteFolder={handleDeleteFolderDirect}
          onCreateNoteInFolder={(fid) => handleCreateNote(fid)}
          onCreateBoardInFolder={(fid) => handleCreateBoard(fid)}
          onOpenNote={(noteId, newTab) => openTabInPane(pane.id, { kind: 'note', noteId }, newTab)}
          onOpenBoard={(boardId) => openTabInPane(pane.id, { kind: 'board', boardId }, true)}
          onOpenFile={(fileId, newTab) => openTabInPane(pane.id, { kind: 'file', fileId }, newTab)}
          onMoveNoteToFolder={handleMoveNoteToFolder}
          onMoveFileToFolder={handleMoveFileToFolder}
          onImportFiles={(fileList, fid) => void handleImportFiles(fileList, fid)}
          showQuickAccess={settings.showQuickAccessOnHome}
          onNotify={showToast}
        />
      );
    }

    if (tab.kind === 'calendar') {
      return (
        <CalendarView
          notes={vault.notes}
          calendarEntries={vault.calendarEntries ?? {}}
          dateColors={vault.dateColors ?? {}}
          isDarkTheme={activeThemeTokens.isDark}
          onSetDateColor={handleSetDateColor}
          onCreateCalendarEntry={handleCreateCalendarEntry}
          onUpdateCalendarEntry={handleUpdateCalendarEntry}
          onDeleteCalendarEntry={handleDeleteCalendarEntry}
          onPromoteCalendarEntry={handlePromoteCalendarEntry}
          onUpdateNoteContent={handleUpdateContent}
          onUpdateNoteTitle={handleUpdateTitle}
          onOpenNoteInEditor={(noteId) => openTabInPane(pane.id, { kind: 'note', noteId })}
          onClose={() => handleCloseTab(pane.id, tab.id)}
        />
      );
    }

    if (tab.kind === 'graph') {
      return (
        <GraphView
          notes={deferredNotes}
          activeNoteId={activeNoteIdForSidebar}
          themeKey={themeKey}
          onOpenNoteById={(noteId) => openTabInPane(pane.id, { kind: 'note', noteId })}
          onOpenWikiLink={handleOpenWikiLink}
          onClose={() => handleCloseTab(pane.id, tab.id)}
        />
      );
    }

    if (tab.kind === 'board') {
      const board = boards.find((b) => b.id === tab.boardId) ?? boards[0];
      return (
        <BoardView
          board={board}
          allBoards={boards}
          folders={vault.folders}
          notes={vault.notes}
          onUpdateBoard={handleUpdateBoard}
          onCreateBoard={() => handleCreateBoard(null)}
          onSelectBoard={(boardId) =>
            updatePane(pane.id, (p) => ({
              ...p,
              tabs: p.tabs.map((t) => (t.id === tab.id ? { ...t, boardId } : t)),
            }))
          }
          onDeleteBoard={handleDeleteBoard}
          onUpdateNoteContent={handleUpdateContent}
          onOpenNoteFullScreen={(noteId) => openTabInPane(pane.id, { kind: 'note', noteId }, true)}
          onNotify={showToast}
        />
      );
    }

    if (tab.kind === 'file') {
      const targetFile = (vault.files ?? []).find((f) => f.id === tab.fileId) ?? null;
      if (!targetFile) {
        return (
          <div className="flex h-full flex-1 flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center">
            <FileIcon className="mb-3 h-9 w-9 text-[var(--text-faint)]" />
            <p className="text-sm font-medium text-[var(--text-heading)]">File not found</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              This imported file may have been removed from the vault.
            </p>
          </div>
        );
      }
      return (
        <DocumentViewer
          file={targetFile}
          onConvertToMarkdown={handleConvertDocxToMarkdown}
          onNotify={showToast}
        />
      );
    }

    const note = vault.notes.find((n) => n.id === tab.noteId) ?? null;
    return (
      <EditorPane
        note={note}
        notes={vault.notes}
        folders={vault.folders}
        editorMode={vault.editorMode}
        lineWidthMode={settings.lineWidthMode}
        autoFormatCode={settings.autoFormatCode}
        spellcheckMode={settings.spellcheckMode}
        syntaxHighlightEnabled={settings.syntaxHighlightEnabled}
        customDictionary={settings.customDictionary}
        editorSplitRatio={layout.editorSplitRatio}
        onChangeSplitRatio={(ratio) => setLayout((prev) => ({ ...prev, editorSplitRatio: ratio }))}
        onChangeMode={handleChangeMode}
        onUpdateTitle={handleUpdateTitle}
        onUpdateContent={handleUpdateContent}
        onMoveNoteToFolder={handleMoveNoteToFolder}
        onCreateFolder={handleCreateFolder}
        onAddCustomDictionaryWord={handleAddCustomDictionaryWord}
        onOpenWikiLink={handleOpenWikiLink}
        onSelectTag={handleSelectTag}
        onSearchInSidebar={handleSearchInSidebar}
        onCreateNote={() => handleCreateNote(null)}
        onNotify={showToast}
      />
    );
  };

  const renderPane = (pane: PaneState, isRightPane = false) => {
    const activeTab = pane.tabs.find((t) => t.id === pane.activeTabId) ?? pane.tabs[0];
    const isFocused = focusedPane.id === pane.id;
    const isDropTargetPane =
      dragPreview !== null && dragPreview.targetPaneId === pane.id && dragPreview.dropZone !== null;
    const activeDropZone = isDropTargetPane ? dragPreview!.dropZone : null;

    const splitSizeStyle = rightPane
      ? splitDirection === 'vertical'
        ? isRightPane
          ? { height: `${(1 - layout.splitPaneRatio) * 100}%`, minHeight: MIN_SPLIT_HEIGHT_PX }
          : { height: `${layout.splitPaneRatio * 100}%`, minHeight: MIN_SPLIT_HEIGHT_PX }
        : isRightPane
          ? { width: `${(1 - layout.splitPaneRatio) * 100}%`, minWidth: MIN_SPLIT_WIDTH_PX }
          : { width: `${layout.splitPaneRatio * 100}%`, minWidth: MIN_SPLIT_WIDTH_PX }
      : undefined;

    return (
      <div
        ref={isRightPane ? rightPaneElRef : leftPaneElRef}
        onMouseDown={() => setActivePaneId(pane.id)}
        onDragOver={(e) => {
          if (
            !activeSidebarDragRef.current &&
            !e.dataTransfer.types.includes('text/folio-note-id') &&
            !e.dataTransfer.types.includes('text/folio-file-id')
          ) {
            return;
          }
          e.preventDefault();
          const hit = hitTestWorkspacePane(e.clientX, e.clientY);
          const item = activeSidebarDragRef.current;
          if (item && hit.paneId) {
            setDragPreview({
              item,
              x: e.clientX,
              y: e.clientY,
              targetPaneId: hit.paneId,
              dropZone: hit.zone,
            });
          }
        }}
        onDrop={(e) => {
          const fileId = e.dataTransfer.getData('text/folio-file-id');
          const noteId = e.dataTransfer.getData('text/folio-note-id');
          const item =
            activeSidebarDragRef.current ??
            (fileId
              ? {
                  source: 'sidebar-file' as const,
                  fileId,
                  label: (vault.files ?? []).find((f) => f.id === fileId)?.name ?? 'Document',
                }
              : noteId
                ? {
                    source: 'sidebar-note' as const,
                    noteId,
                    label: vault.notes.find((n) => n.id === noteId)?.title ?? 'Note',
                  }
                : null);
          if (!item) return;
          e.preventDefault();
          const hit = hitTestWorkspacePane(e.clientX, e.clientY);
          activeSidebarDragRef.current = null;
          setDragPreview(null);
          executeWorkspaceDrop(item, hit.paneId ?? pane.id, hit.zone ?? 'center');
        }}
        style={splitSizeStyle}
        className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden ${
          rightPane
            ? splitDirection === 'vertical'
              ? 'w-full shrink-0'
              : 'h-full shrink-0'
            : 'h-full flex-1'
        } ${isFocused && rightPane ? 'ring-1 ring-inset ring-[var(--border-strong)]' : ''}`}
      >
        {/* Per-Pane Tab Bar (height 48px on primary top header to match Electron titleBarOverlay) */}
        <header
          className={`titlebar-drag surface-header flex h-12 shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2 ${
            isElectronWindows && (!rightPane || isRightPane) && splitDirection === 'horizontal'
              ? 'pr-[140px]'
              : ''
          }`}
        >
          {/* Left Controls on primary pane */}
          {!isRightPane && (
            <button
              type="button"
              onClick={handleToggleLeftSidebar}
              aria-label={vault.leftSidebarOpen ? 'Collapse file explorer' : 'Expand file explorer'}
              title="Toggle explorer (Ctrl/Cmd + \)"
              className="titlebar-no-drag flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}

          {/* Equal-Width Auto-Shrinking Tabs with Spam-Close Width Lock */}
          <div
            onMouseLeave={() => {
              setLockedTabWidth((cur) => (cur && cur.paneId === pane.id ? null : cur));
            }}
            className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-1"
          >
            {pane.tabs.map((tab, index) => {
              const active = tab.id === activeTab.id;
              const nextTab = pane.tabs[index + 1];
              const showDivider = Boolean(nextTab) && !active && nextTab.id !== activeTab.id;
              const isNarrowMode = pane.tabs.length > 4;
              const tabLabel = getTabLabel(tab);
              const isLocked = lockedTabWidth?.paneId === pane.id;
              return (
                <div
                  key={tab.id}
                  onPointerDown={(e) => startTabPointerDrag(e, pane.id, tab, tabLabel)}
                  onClick={() => updatePane(pane.id, (p) => ({ ...p, activeTabId: tab.id }))}
                  title={tabLabel}
                  style={
                    isLocked
                      ? {
                          width: `${lockedTabWidth.width}px`,
                          flex: '0 0 auto',
                        }
                      : undefined
                  }
                  className={`titlebar-no-drag tab-chrome-item group relative flex h-[34px] min-w-[80px] max-w-[220px] flex-1 basis-0 cursor-grab select-none items-center gap-1.5 rounded-lg border px-2 text-xs font-medium active:cursor-grabbing ${
                    active
                      ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)] shadow-sm'
                      : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className={`shrink-0 ${active ? 'text-[var(--text-heading)]' : 'opacity-75'}`}>
                    {renderTabIcon(tab.kind)}
                  </span>
                  <span className="min-w-0 flex-1 truncate py-0.5 leading-[1.6]">{tabLabel}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const tabEl = e.currentTarget.parentElement;
                      if (tabEl) {
                        const rectWidth = tabEl.getBoundingClientRect().width;
                        if (rectWidth > 0) {
                          setLockedTabWidth({ paneId: pane.id, width: rectWidth });
                        }
                      }
                      handleCloseTab(pane.id, tab.id);
                    }}
                    aria-label={`Close ${tabLabel} tab`}
                    className={`shrink-0 items-center justify-center rounded p-0.5 transition-[opacity,width] duration-120 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-none ${
                      active
                        ? 'inline-flex w-4 opacity-80 hover:opacity-100'
                        : isNarrowMode
                          ? 'hidden w-0 opacity-0 group-hover:inline-flex group-hover:w-4 group-hover:opacity-80 hover:opacity-100'
                          : 'inline-flex w-4 opacity-60 group-hover:opacity-100'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                  {showDivider && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-[2px] top-2 bottom-2 w-px bg-[var(--border-subtle)] group-hover:opacity-0"
                    />
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => openTabInPane(pane.id, { kind: 'home', folderId: null }, true, true)}
              aria-label="Open new tab"
              title="New tab (Ctrl/Cmd + T)"
              className="titlebar-no-drag ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Right Pane Actions */}
          <div className="titlebar-no-drag flex shrink-0 items-center gap-1">
            {!isRightPane && (
              <button
                type="button"
                onClick={handleToggleSplitPane}
                aria-label={rightPane ? 'Close split pane' : 'Split pane right'}
                title={rightPane ? 'Close split pane' : 'Split pane right'}
                className={`motion-press flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  rightPane
                    ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                    : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                }`}
              >
                <Columns2 className="h-4 w-4" />
              </button>
            )}

            {isRightPane && (
              <button
                type="button"
                onClick={() => {
                  setRightPane(null);
                  setActivePaneId('left');
                }}
                aria-label="Close right split pane"
                title="Close split pane"
                className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {(!rightPane || isRightPane) && (
              <>
                {activeNoteIdForSidebar && focusedTab?.kind === 'note' && (
                  <button
                    type="button"
                    onClick={handleExportCurrent}
                    aria-label="Export current note as Markdown"
                    title="Export current note (.md)"
                    className="hidden h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] sm:flex"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenSettings}
                  aria-label="Settings"
                  title="Settings (Ctrl/Cmd + ,)"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </header>

        {/* Active View Content + Live Split Drop Zone Overlay */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {renderPaneContent(pane, activeTab)}

          {activeDropZone && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2 z-40"
            >
              <div
                className={`absolute flex items-center justify-center rounded-lg border border-[var(--text-heading)]/45 bg-[var(--text-heading)]/10 backdrop-blur-[1px] transition-all duration-150 ${
                  activeDropZone === 'left'
                    ? 'inset-y-0 left-0 w-1/2'
                    : activeDropZone === 'right'
                      ? 'inset-y-0 right-0 w-1/2'
                      : activeDropZone === 'top'
                        ? 'inset-x-0 top-0 h-1/2'
                        : activeDropZone === 'bottom'
                          ? 'inset-x-0 bottom-0 h-1/2'
                          : 'inset-0'
                }`}
              >
                <span className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-heading)] shadow-xl">
                  {activeDropZone === 'left'
                    ? 'Split Left'
                    : activeDropZone === 'right'
                      ? 'Split Right'
                      : activeDropZone === 'top'
                        ? 'Split Top'
                        : activeDropZone === 'bottom'
                          ? 'Split Bottom'
                          : 'Open Here'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const leftSidebarContent = (
    <LeftSidebar
      notes={vault.notes}
      files={vault.files ?? []}
      folders={vault.folders}
      noteTagsMap={noteTagsMap}
      activeNoteId={activeNoteIdForSidebar}
      activeFileId={focusedTab?.kind === 'file' ? focusedTab.fileId ?? null : null}
      activeFolderId={focusedTab?.kind === 'home' ? focusedTab.folderId ?? null : null}
      expandedFolderIds={vault.expandedFolderIds}
      searchQuery={searchQuery}
      deferredSearchQuery={deferredSearchQuery}
      activeTagFilter={activeTagFilter}
      saveStatus={saveStatus}
      searchInputRef={searchInputRef}
      onSearchChange={setSearchQuery}
      onClearTagFilter={handleClearTagFilter}
      onSelectNote={handleSelectNote}
      onSelectFile={handleSelectFile}
      onCreateNote={(fid) => handleCreateNote(fid)}
      onCreateFolder={handleCreateFolder}
      onMoveFolder={handleMoveFolder}
      onRenameFolder={handleRenameFolder}
      onToggleFolder={handleToggleFolder}
      onCollapseAllFolders={handleCollapseAllFolders}
      onExpandAllFolders={handleExpandAllFolders}
      onDeleteNoteRequest={handleDeleteNoteRequest}
      onDeleteFileRequest={handleDeleteFileRequest}
      onDeleteFolderRequest={handleDeleteFolderRequest}
      onMoveNoteToFolder={handleMoveNoteToFolder}
      onMoveFileToFolder={handleMoveFileToFolder}
      onImportFiles={(fileList, fid) => void handleImportFiles(fileList, fid)}
      onSidebarDragStart={(meta) => {
        activeSidebarDragRef.current =
          meta.kind === 'file'
            ? { source: 'sidebar-file', fileId: meta.id, label: meta.label }
            : { source: 'sidebar-note', noteId: meta.id, label: meta.label };
      }}
      onSidebarDragEnd={() => {
        activeSidebarDragRef.current = null;
        setDragPreview(null);
      }}
      onExportAll={handleExportAll}
      onOpenSettings={handleOpenSettings}
      onCloseMobile={() => setMobileLeftOpen(false)}
    />
  );

  return (
    <div className="folio-ambient relative flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Slim Far-Left Obsidian-style Vertical Ribbon Bar */}
      <nav
        aria-label="Workspace navigation"
        className="surface-sidebar flex h-full w-11 shrink-0 flex-col items-center justify-between border-r border-[var(--border-subtle)] py-2.5"
      >
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => openTabInPane(activePaneId, { kind: 'home', folderId: null }, true)}
            aria-label="Home folders dashboard"
            title="Home (Folders)"
            className={`motion-press flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              focusedTab?.kind === 'home'
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <Home className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleToggleLeftSidebar}
            aria-label="Toggle notes explorer"
            title="Files Explorer (Ctrl/Cmd + \)"
            className={`motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-transparent transition-colors ${
              vault.leftSidebarOpen
                ? 'text-[var(--text-heading)] hover:bg-[var(--bg-hover)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <FolderOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              openTabInPane(
                activePaneId,
                { kind: 'board', boardId: boards[0]?.id },
                true
              )
            }
            aria-label="Open infinite board"
            title="User Board (Infinite Canvas)"
            className={`motion-press flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              focusedTab?.kind === 'board'
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openTabInPane(activePaneId, { kind: 'calendar' }, true)}
            aria-label="Open calendar"
            title="Calendar (Ctrl/Cmd + Shift + C)"
            className={`motion-press flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              focusedTab?.kind === 'calendar'
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <CalendarIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openTabInPane(activePaneId, { kind: 'graph' }, true)}
            aria-label="Open graph view"
            title="Graph View (Ctrl/Cmd + G)"
            className={`motion-press flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              focusedTab?.kind === 'graph'
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
            }`}
          >
            <Network className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenSettings}
          aria-label="Open settings"
          title="Settings (Ctrl/Cmd + ,)"
          className="motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
        >
          <Settings className="h-4 w-4" />
        </button>
      </nav>

      {/* Desktop Left Fixed 260px File Sidebar (always mounted for smooth asymmetric CSS toggle transition) */}
      <div
        aria-hidden={!vault.leftSidebarOpen}
        data-open={vault.leftSidebarOpen}
        style={{
          width: vault.leftSidebarOpen ? 260 : 0,
          opacity: vault.leftSidebarOpen ? 1 : 0,
        }}
        className="explorer-drawer hidden h-full shrink-0 lg:flex"
      >
        <div className="explorer-drawer-inner h-full w-[260px] shrink-0">
          {leftSidebarContent}
        </div>
      </div>

      {/* Mobile Left Drawer */}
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
            onClick={() => setMobileLeftOpen(false)}
            className="flex-1 bg-[var(--overlay)]"
          />
        </div>
      )}

      {/* Main Workspace Area (1 or 2 Split Panes — horizontal or vertical) */}
      <div
        ref={workspaceRef}
        className={`flex min-w-0 flex-1 overflow-hidden ${
          rightPane && splitDirection === 'vertical' ? 'flex-col' : 'flex-row'
        }`}
      >
        {renderPane(leftPane, false)}

        {rightPane && (
          <>
            <div
              role="separator"
              aria-orientation={splitDirection === 'vertical' ? 'horizontal' : 'vertical'}
              aria-label="Resize split panes"
              data-dragging={draggingPaneSplit}
              onPointerDown={startSplitPaneResize}
              className={
                splitDirection === 'vertical'
                  ? 'resize-handle-vertical h-[5px] w-full bg-[var(--border-subtle)]/80'
                  : 'resize-handle h-full w-[5px] bg-[var(--border-subtle)]/80'
              }
            />
            {renderPane(rightPane, true)}
          </>
        )}
      </div>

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
            : dialog?.type === 'delete-file'
              ? `Delete "${dialog.file.name}"?`
              : dialog?.type === 'delete-folder'
                ? `Remove folder "${dialog.folder.name}"?`
                : 'Restore clean Welcome workspace?'
        }
        description={
          dialog?.type === 'delete-note'
            ? 'This permanently removes the note from local storage. Backlinks pointing to it will become unresolved links.'
            : dialog?.type === 'delete-file'
              ? 'This permanently removes the imported file from your local vault storage.'
              : dialog?.type === 'delete-folder'
                ? 'Notes and files inside this folder will be kept and moved back to the root of your vault.'
                : 'This replaces your current local vault with a fresh empty vault containing only the Welcome guide note.'
        }
        confirmLabel={
          dialog?.type === 'delete-note'
            ? 'Delete Note'
            : dialog?.type === 'delete-file'
              ? 'Delete File'
              : dialog?.type === 'delete-folder'
                ? 'Remove Folder'
                : 'Reset Vault'
        }
        onConfirm={confirmDialogAction}
        onCancel={() => setDialog(null)}
      />

      {/* Floating Ghost Pill during Tab / Sidebar File Drag */}
      {dragPreview && (
        <div
          aria-hidden="true"
          style={{
            left: dragPreview.x + 14,
            top: dragPreview.y + 12,
          }}
          className="pointer-events-none fixed z-[9999] flex max-w-[240px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-heading)] shadow-2xl shadow-black/60"
        >
          {dragPreview.item.source === 'sidebar-file' ? (
            <FileIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          ) : dragPreview.item.source === 'tab' ? (
            renderTabIcon(dragPreview.item.tab.kind)
          ) : (
            <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          )}
          <span className="truncate">{dragPreview.item.label}</span>
        </div>
      )}

      {/* Ephemeral Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-toast surface-popover pointer-events-none fixed bottom-5 left-1/2 z-50 rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-heading)] shadow-xl shadow-black/35"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
