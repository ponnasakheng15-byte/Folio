import type { Folder } from '../types/vault';

export interface FlattenedFolderNode {
  folder: Folder;
  depth: number;
  pathLabel: string;
}

export function sortFoldersPinnedFirst(folders: Folder[]): Folder[] {
  return [...folders].sort((a, b) => {
    const aPin = a.pinned ? 1 : 0;
    const bPin = b.pinned ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    return a.name.localeCompare(b.name);
  });
}

export function getFolderChildren(folders: Folder[], parentId: string | null): Folder[] {
  return folders
    .filter((f) => (f.parentId ?? null) === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getFolderDepth(folders: Folder[], folderId: string | null): number {
  if (!folderId) return 0;
  const byId = new Map(folders.map((f) => [f.id, f]));
  let depth = 0;
  let current = byId.get(folderId);
  const seen = new Set<string>();
  while (current?.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = byId.get(current.parentId);
    if (!parent) break;
    depth += 1;
    current = parent;
  }
  return depth;
}

export function getFolderBreadcrumbs(folders: Folder[], folderId: string | null): Folder[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: Folder[] = [];
  const seen = new Set<string>();
  let current = byId.get(folderId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.push(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain.reverse();
}

export function getFolderPathLabel(folders: Folder[], folderId: string | null): string {
  const crumbs = getFolderBreadcrumbs(folders, folderId);
  if (crumbs.length === 0) return 'No Folder';
  return crumbs.map((f) => f.name).join(' / ');
}

/**
 * Returns [folderId, parentId, grandparentId, ...] with cycle protection.
 */
export function getAncestorFolderIds(folders: Folder[], folderId: string | null): string[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const ids: string[] = [];
  const seen = new Set<string>();
  let currentId: string | null = folderId;
  while (currentId && !seen.has(currentId)) {
    seen.add(currentId);
    ids.push(currentId);
    const current = byId.get(currentId);
    currentId = current?.parentId ?? null;
  }
  return ids;
}

/**
 * Adds targetFolderId and all of its ancestor folders to expandedIds.
 * Returns the original array reference if nothing new needs to be added.
 */
export function expandFolderPath(
  expandedIds: string[],
  folders: Folder[],
  targetFolderId: string | null
): string[] {
  if (!targetFolderId) return expandedIds;
  const chain = getAncestorFolderIds(folders, targetFolderId);
  if (chain.length === 0) return expandedIds;
  const existing = new Set(expandedIds);
  const missing = chain.filter((id) => !existing.has(id));
  if (missing.length === 0) return expandedIds;
  return [...expandedIds, ...missing];
}

export function getSubtreeFolderIds(folders: Folder[], rootFolderId: string): Set<string> {
  const result = new Set<string>([rootFolderId]);
  const childrenByParent = new Map<string, string[]>();
  for (const f of folders) {
    const pid = f.parentId ?? null;
    if (!pid) continue;
    if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
    childrenByParent.get(pid)!.push(f.id);
  }
  const queue = [rootFolderId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const childId of childrenByParent.get(current) ?? []) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

export function isFolderDescendant(
  folders: Folder[],
  candidateId: string,
  ancestorId: string
): boolean {
  if (candidateId === ancestorId) return false;
  const subtree = getSubtreeFolderIds(folders, ancestorId);
  return subtree.has(candidateId);
}

export function canMoveFolder(
  folders: Folder[],
  folderId: string,
  targetParentId: string | null
): boolean {
  if (targetParentId === null) return true;
  if (folderId === targetParentId) return false;
  // Prevent cycles: cannot move a folder into any of its descendants
  if (isFolderDescendant(folders, targetParentId, folderId)) return false;
  return true;
}

export function flattenFolderTree(folders: Folder[]): FlattenedFolderNode[] {
  const out: FlattenedFolderNode[] = [];
  const childrenMap = new Map<string | null, Folder[]>();
  for (const f of folders) {
    const key = f.parentId ?? null;
    if (!childrenMap.has(key)) childrenMap.set(key, []);
    childrenMap.get(key)!.push(f);
  }
  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  const knownIds = new Set(folders.map((f) => f.id));
  const visited = new Set<string>();

  const walk = (parentId: string | null, depth: number, prefix: string[]) => {
    const children = childrenMap.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      const nextPath = [...prefix, child.name];
      out.push({
        folder: child,
        depth,
        pathLabel: nextPath.join(' / '),
      });
      walk(child.id, depth + 1, nextPath);
    }
  };

  walk(null, 0, []);

  // Safety: surface any orphaned folders whose parentId points to a deleted folder
  for (const f of folders) {
    if (!visited.has(f.id) && (!f.parentId || !knownIds.has(f.parentId))) {
      visited.add(f.id);
      out.push({ folder: f, depth: 0, pathLabel: f.name });
      walk(f.id, 1, [f.name]);
    }
  }

  return out;
}

/**
 * Generates the next unique default folder name among siblings:
 * "New Folder", "New Folder 2", "New Folder 3", ...
 */
export function getNextDefaultFolderName(
  folders: Folder[],
  parentId: string | null,
  baseName = 'New Folder'
): string {
  const siblingNames = new Set(
    folders
      .filter((f) => (f.parentId ?? null) === parentId)
      .map((f) => f.name.trim().toLowerCase())
  );
  if (!siblingNames.has(baseName.toLowerCase())) {
    return baseName;
  }
  let counter = 2;
  while (siblingNames.has(`${baseName} ${counter}`.toLowerCase())) {
    counter += 1;
  }
  return `${baseName} ${counter}`;
}

export function formatFolderPreviewDate(timestamp: number): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '';
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${weekdays[d.getDay()]}, ${day} ${months[d.getMonth()]} ${d.getFullYear()} ${hh}:${mm}`;
}

