export interface Note {
  id: string;
  title: string;
  content: string;
  folderId: string | null;
  dateKey?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export type EditorMode = 'write' | 'split' | 'preview';

export interface VaultState {
  notes: Note[];
  folders: Folder[];
  activeNoteId: string | null;
  expandedFolderIds: string[];
  editorMode: EditorMode;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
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
