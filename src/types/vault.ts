export interface Note {
  id: string;
  title: string;
  content: string;
  folderId: string | null;
  dateKey?: string;
  createdAt: number;
  updatedAt: number;
}

export type FileKind =
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'epub'
  | 'code'
  | 'image'
  | 'audio'
  | 'video'
  | 'archive'
  | 'other';

export interface VaultFile {
  id: string;
  name: string;
  ext: string; // lowercase without dot e.g. 'pdf', 'docx', 'xlsx', 'png'
  mimeType: string;
  size: number;
  kind: FileKind;
  folderId: string | null;
  storageKey: string; // IndexedDB key or Electron relative filename
  createdAt: number;
  updatedAt: number;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  color?: string;
  coverImage?: string; // data URL for small images/GIFs
  coverFileId?: string; // IndexedDB/Electron key for large images/GIFs
  coverImageName?: string;
  pinned?: boolean;
  createdAt: number;
}

export type EditorMode = 'write' | 'split' | 'preview';

export interface CalendarEntry {
  id: string;
  dateKey: string;
  title: string;
  content: string;
  promotedNoteId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface VaultState {
  notes: Note[];
  folders: Folder[];
  files?: VaultFile[];
  activeNoteId: string | null;
  expandedFolderIds: string[];
  editorMode: EditorMode;
  leftSidebarOpen: boolean;
  dateColors?: Record<string, string>;
  calendarEntries?: Record<string, CalendarEntry[]>;
}

export type TabKind = 'note' | 'home' | 'calendar' | 'graph' | 'board' | 'file';

export interface WorkspaceTab {
  id: string;
  kind: TabKind;
  noteId?: string;
  boardId?: string;
  fileId?: string;
  folderId?: string | null;
}

export type BoardBackground = 'theme' | 'blueprint' | 'dots' | 'grid' | 'paper';

export type BoardTool =
  | 'select'
  | 'pen'
  | 'marker'
  | 'highlighter'
  | 'eraser'
  | 'sticky'
  | 'text'
  | 'shape'
  | 'frame'
  | 'checklist'
  | 'note'
  | 'arrow'
  | 'laser';

export type BoardShapeKind = 'rectangle' | 'circle' | 'diamond' | 'pill';
export type BoardFillMode = 'solid' | 'tinted' | 'outline';
export type BoardBorderStyle = 'solid' | 'dashed';

export interface BoardChecklistEntry {
  id: string;
  text: string;
  done: boolean;
}

export interface BoardPoint {
  x: number;
  y: number;
}

export interface BoardStroke {
  id: string;
  tool: 'pen' | 'marker' | 'highlighter';
  color: string;
  width: number;
  points: BoardPoint[];
}

export type BoardItemKind =
  | 'sticky'
  | 'text'
  | 'image'
  | 'shape'
  | 'frame'
  | 'checklist'
  | 'note';

export interface BoardItem {
  id: string;
  kind: BoardItemKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  text?: string;
  color?: string;
  textColor?: string;
  fontSize?: number;
  imageDataUrl?: string;
  imageAlt?: string;
  // Upgraded creative & organization fields
  shapeKind?: BoardShapeKind;
  fillMode?: BoardFillMode;
  borderStyle?: BoardBorderStyle;
  label?: string;
  noteId?: string;
  checklist?: BoardChecklistEntry[];
  locked?: boolean;
  zIndex?: number;
}

export interface BoardArrow {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  width: number;
  curved?: boolean;
}

export interface Board {
  id: string;
  title: string;
  folderId: string | null;
  background: BoardBackground;
  items: BoardItem[];
  strokes: BoardStroke[];
  arrows: BoardArrow[];
  viewport: {
    x: number;
    y: number;
    zoom: number;
  };
  createdAt: number;
  updatedAt: number;
}

export interface BacklinkEntry {
  sourceNoteId: string;
  sourceTitle: string;
  folderName: string | null;
  context: string;
  lineNumber: number;
}

export interface OutgoingLinkEntry {
  targetTitle: string;
  displayLabel: string;
  exists: boolean;
  targetNoteId: string | null;
  count: number;
}

export interface TagEntry {
  tag: string;
  count: number;
  noteIds: string[];
}

export interface WikiAutocompleteMatch {
  query: string;
  startIndex: number;
  endIndex: number;
}

export type GraphScope = 'global' | 'local';

export interface GraphNode {
  id: string;
  noteId: string | null;
  title: string;
  exists: boolean;
  degree: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  tags: string[];
  folderId: string | null;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  exists: boolean;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}
