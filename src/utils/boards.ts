import type { Board, BoardBackground } from '../types/vault';

export const BOARDS_STORAGE_KEY = 'folio-boards-v1';
export const LAYOUT_STORAGE_KEY = 'folio-layout-v1';

export interface FolderColorPreset {
  id: string;
  name: string;
  hex: string;
}

export const FOLDER_COLOR_PRESETS: FolderColorPreset[] = [
  { id: 'violet', name: 'Violet', hex: '#8b5cf6' },
  { id: 'lime', name: 'Lime', hex: '#a3e635' },
  { id: 'sky', name: 'Sky Blue', hex: '#38bdf8' },
  { id: 'yellow', name: 'Warm Yellow', hex: '#facc15' },
  { id: 'coral', name: 'Coral Pink', hex: '#fb7185' },
  { id: 'emerald', name: 'Emerald', hex: '#34d399' },
  { id: 'charcoal', name: 'Charcoal', hex: '#52525b' },
];

export const BOARD_BACKGROUNDS: Array<{ id: BoardBackground; label: string }> = [
  { id: 'theme', label: 'Match Theme' },
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'dots', label: 'Dot Grid' },
  { id: 'grid', label: 'Graph Grid' },
  { id: 'paper', label: 'Warm Paper' },
];

export function createBoard(title = 'Untitled Board', folderId: string | null = null): Board {
  const now = Date.now();
  return {
    id: `board-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    folderId,
    background: 'dots',
    items: [],
    strokes: [],
    arrows: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    createdAt: now,
    updatedAt: now,
  };
}

export function loadBoards(): Board[] {
  try {
    const raw = window.localStorage.getItem(BOARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is Board => Boolean(b) && typeof b.id === 'string' && typeof b.title === 'string'
    );
  } catch {
    return [];
  }
}

export function saveBoards(boards: Board[]): void {
  try {
    window.localStorage.setItem(BOARDS_STORAGE_KEY, JSON.stringify(boards));
  } catch {
    // Handle storage quota gracefully without crashing canvas
  }
}

export interface LayoutPreferences {
  leftSidebarWidth: number;
  splitPaneRatio: number; // 0..1 fraction for left workspace pane
  editorSplitRatio: number; // 0..1 fraction for write editor inside split view
}

export const DEFAULT_LAYOUT: LayoutPreferences = {
  leftSidebarWidth: 256,
  splitPaneRatio: 0.5,
  editorSplitRatio: 0.5,
};

export function clampSidebarWidth(width: number): number {
  return Math.max(220, Math.min(420, Math.round(width)));
}

export function clampSplitRatio(ratio: number, totalWidth: number, minPaneWidth = 320): number {
  if (!Number.isFinite(totalWidth) || totalWidth <= minPaneWidth * 2) return 0.5;
  const minRatio = minPaneWidth / totalWidth;
  const maxRatio = 1 - minRatio;
  return Math.max(minRatio, Math.min(maxRatio, ratio));
}

export function loadLayoutPreferences(): LayoutPreferences {
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const p = JSON.parse(raw) as Partial<LayoutPreferences>;
    return {
      leftSidebarWidth:
        typeof p.leftSidebarWidth === 'number' && Number.isFinite(p.leftSidebarWidth)
          ? clampSidebarWidth(p.leftSidebarWidth)
          : DEFAULT_LAYOUT.leftSidebarWidth,
      splitPaneRatio:
        typeof p.splitPaneRatio === 'number' && Number.isFinite(p.splitPaneRatio)
          ? Math.max(0.2, Math.min(0.8, p.splitPaneRatio))
          : DEFAULT_LAYOUT.splitPaneRatio,
      editorSplitRatio:
        typeof p.editorSplitRatio === 'number' && Number.isFinite(p.editorSplitRatio)
          ? Math.max(0.25, Math.min(0.75, p.editorSplitRatio))
          : DEFAULT_LAYOUT.editorSplitRatio,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}
