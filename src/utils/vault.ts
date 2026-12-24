import type {
  BacklinkEntry,
  Folder,
  Note,
  OutgoingLinkEntry,
  TagEntry,
  VaultState,
  WikiAutocompleteMatch,
} from '../types/vault';
import { extractTags, extractWikiLinks, stripCodeForScanning } from './markdown';

export function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function findNoteByTitle(notes: Note[], title: string): Note | undefined {
  const normalized = normalizeTitle(title);
  if (!normalized) return undefined;
  return notes.find((note) => normalizeTitle(note.title) === normalized);
}

export function generateUniqueTitle(notes: Note[], baseTitle: string): string {
  const trimmed = baseTitle.trim() || 'Untitled';
  const existing = new Set(notes.map((n) => normalizeTitle(n.title)));
  if (!existing.has(normalizeTitle(trimmed))) {
    return trimmed;
  }
  let counter = 2;
  while (existing.has(normalizeTitle(`${trimmed} ${counter}`))) {
    counter += 1;
  }
  return `${trimmed} ${counter}`;
}

export function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '');
  return cleaned || 'untitled';
}

export function computeBacklinks(
  notes: Note[],
  folders: Folder[],
  targetNote: Note | null
): BacklinkEntry[] {
  if (!targetNote) return [];
  const targetKey = normalizeTitle(targetNote.title);
  if (!targetKey) return [];

  const folderMap = new Map(folders.map((f) => [f.id, f.name]));
  const entries: BacklinkEntry[] = [];

  for (const note of notes) {
    if (note.id === targetNote.id) continue;
    const scannedLines = stripCodeForScanning(note.content).split('\n');
    const rawLines = note.content.split('\n');

    for (let i = 0; i < scannedLines.length; i++) {
      const links = extractWikiLinks(scannedLines[i]);
      const matchesTarget = links.some((link) => normalizeTitle(link.target) === targetKey);
      if (matchesTarget) {
        const snippet = rawLines[i].trim().slice(0, 140);
        entries.push({
          sourceNoteId: note.id,
          sourceTitle: note.title,
          folderName: note.folderId ? folderMap.get(note.folderId) ?? null : null,
          context: snippet || `Linked to [[${targetNote.title}]]`,
          lineNumber: i + 1,
        });
      }
    }
  }

  return entries;
}

export function computeOutgoingLinks(
  notes: Note[],
  sourceNote: Note | null
): OutgoingLinkEntry[] {
  if (!sourceNote) return [];
  const byTitle = new Map<string, Note>();
  for (const n of notes) {
    byTitle.set(normalizeTitle(n.title), n);
  }

  const links = extractWikiLinks(sourceNote.content);
  const aggregated = new Map<string, OutgoingLinkEntry>();

  for (const link of links) {
    const key = normalizeTitle(link.target);
    if (!key) continue;
    const existingEntry = aggregated.get(key);
    if (existingEntry) {
      existingEntry.count += 1;
      continue;
    }
    const targetNote = byTitle.get(key) ?? null;
    aggregated.set(key, {
      targetTitle: targetNote ? targetNote.title : link.target,
      displayLabel: link.alias,
      exists: Boolean(targetNote),
      targetNoteId: targetNote ? targetNote.id : null,
      count: 1,
    });
  }

  return Array.from(aggregated.values()).sort((a, b) =>
    a.targetTitle.localeCompare(b.targetTitle)
  );
}

export function computeTagIndex(notes: Note[]): TagEntry[] {
  const tagMap = new Map<string, Set<string>>();

  for (const note of notes) {
    const tags = extractTags(note.content);
    for (const tag of tags) {
      if (!tagMap.has(tag)) {
        tagMap.set(tag, new Set());
      }
      tagMap.get(tag)!.add(note.id);
    }
  }

  return Array.from(tagMap.entries())
    .map(([tag, noteIdSet]) => ({
      tag,
      count: noteIdSet.size,
      noteIds: Array.from(noteIdSet),
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag);
    });
}

export function filterNotes(
  notes: Note[],
  query: string,
  activeTag: string | null,
  noteTagsMap?: Map<string, string[]>
): Note[] {
  const q = query.trim().toLowerCase();
  const tagFilter = activeTag ? activeTag.trim().toLowerCase().replace(/^#/, '') : null;

  return notes.filter((note) => {
    if (tagFilter) {
      const noteTags = noteTagsMap?.get(note.id) ?? extractTags(note.content);
      if (!noteTags.includes(tagFilter)) return false;
    }
    if (!q) return true;
    return (
      note.title.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q)
    );
  });
}

/**
 * Inspect text immediately preceding the cursor to detect an open `[[query` wiki-link trigger.
 */
export function getWikiAutocompleteAtCursor(
  content: string,
  cursorIndex: number
): WikiAutocompleteMatch | null {
  const safeCursor = Math.max(0, Math.min(cursorIndex, content.length));
  const before = content.slice(0, safeCursor);
  const openIdx = before.lastIndexOf('[[');
  if (openIdx === -1) return null;

  const afterOpen = before.slice(openIdx + 2);
  // Cancel if user closed the bracket, pressed newline, or typed an alias pipe
  if (afterOpen.includes(']]') || afterOpen.includes('\n') || afterOpen.includes('[')) {
    return null;
  }

  return {
    query: afterOpen.split('|')[0],
    startIndex: openIdx,
    endIndex: safeCursor,
  };
}

export function applyWikiAutocomplete(
  content: string,
  match: WikiAutocompleteMatch,
  selectedTitle: string
): { content: string; cursorPosition: number } {
  const before = content.slice(0, match.startIndex);
  const after = content.slice(match.endIndex);
  // Avoid duplicating closing ]] if already right after cursor
  const hasClosing = after.startsWith(']]');
  const inserted = `[[${selectedTitle}]]`;
  const remainder = hasClosing ? after.slice(2) : after;
  return {
    content: `${before}${inserted}${remainder}`,
    cursorPosition: before.length + inserted.length,
  };
}

export function renameWikiLinksInContent(
  content: string,
  oldTitle: string,
  newTitle: string
): string {
  const oldKey = normalizeTitle(oldTitle);
  if (!oldKey || oldKey === normalizeTitle(newTitle)) return content;

  return content.replace(/\[\[([^\]|\n]+)(\|[^\]\n]+)?\]\]/g, (full, target: string, alias?: string) => {
    if (normalizeTitle(target) !== oldKey) return full;
    return `[[${newTitle.trim()}${alias ?? ''}]]`;
  });
}

export function formatVaultAsCombinedMarkdown(notes: Note[], folders: Folder[]): string {
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));
  const sections = [...notes]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((note) => {
      const path = note.folderId ? `${folderMap.get(note.folderId) ?? 'Folder'}/${note.title}` : note.title;
      return `<!-- Note: ${path}.md -->\n${note.content.trimEnd()}\n`;
    });
  return sections.join('\n---\n\n');
}

export function getDescendantFolderIds(folders: Folder[], rootFolderId: string): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        added = true;
      }
    }
  }
  return result;
}

export function isValidVaultState(value: unknown): value is VaultState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<VaultState>;
  return (
    Array.isArray(candidate.notes) &&
    Array.isArray(candidate.folders) &&
    candidate.notes.every(
      (n) =>
        n &&
        typeof n.id === 'string' &&
        typeof n.title === 'string' &&
        typeof n.content === 'string'
    )
  );
}
