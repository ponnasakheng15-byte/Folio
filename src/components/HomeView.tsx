import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  FilePlus2,
  FileText,
  FolderPlus,
  ImagePlus,
  ImageOff,
  LayoutGrid,
  MoreHorizontal,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { Board, Folder, Note, VaultFile } from '../types/vault';
import { FOLDER_COLOR_PRESETS } from '../utils/boards';
import {
  formatFileSize,
  getFileBadgeLabel,
  getFileExtension,
  readBinaryFile,
  saveBinaryFile,
} from '../utils/fileStore';
import { createId } from '../utils/vault';
import {
  canMoveFolder,
  formatFolderPreviewDate,
  getFolderBreadcrumbs,
  getFolderChildren,
  getNextDefaultFolderName,
  getSubtreeFolderIds,
  sortFoldersPinnedFirst,
} from '../utils/folderTree';
import {
  deriveFolderSleeveColors,
  extractDominantColorFromImageSrc,
} from '../utils/colorExtract';
import { FolderCoverCropperModal } from './FolderCoverCropperModal';
import { BackToTopButton } from './BackToTopButton';

const COVER_INLINE_LIMIT_BYTES = 400 * 1024;
const ALLOWED_COVER_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif']);
const ALLOWED_COVER_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif']);

export interface FolderCoverPatch {
  coverImage?: string;
  coverFileId?: string;
  coverImageName?: string;
}

interface HomeViewProps {
  folders: Folder[];
  notes: Note[];
  boards: Board[];
  files?: VaultFile[];
  activeFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  onCreateFolder: (name: string, parentId?: string | null) => Folder;
  onMoveFolder?: (folderId: string, targetParentId: string | null) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onUpdateFolderColor: (folderId: string, color: string) => void;
  onUpdateFolderCover?: (folderId: string, cover: FolderCoverPatch | null) => void;
  onTogglePinFolder?: (folderId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onCreateNoteInFolder: (folderId: string | null) => void;
  onCreateBoardInFolder: (folderId: string | null) => void;
  onOpenNote: (noteId: string, newTab?: boolean) => void;
  onOpenBoard: (boardId: string) => void;
  onOpenFile?: (fileId: string, newTab?: boolean) => void;
  onMoveNoteToFolder: (noteId: string, folderId: string | null) => void;
  onMoveFileToFolder?: (fileId: string, folderId: string | null) => void;
  onImportFiles?: (fileList: FileList | File[], folderId: string | null) => void;
  onNotify?: (message: string) => void;
  showQuickAccess?: boolean;
}

interface MenuAnchor {
  folder: Folder;
  rect: DOMRect;
  containerLeft: number;
  triggerEl: HTMLElement | null;
}

function getNoteSnippet(note: Note): string {
  const clean = note.content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/[*_`~>+=]/g, '')
    .trim();
  return clean.slice(0, 120) || 'Empty note';
}

function FolderCoverImage({ folder }: { folder: Folder }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (folder.coverImage || !folder.coverFileId) {
      setBlobUrl(null);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    void readBinaryFile(folder.coverFileId)
      .then((blob) => {
        if (cancelled || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setBlobUrl(null);
      });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [folder.coverImage, folder.coverFileId]);

  const src = folder.coverImage || blobUrl;
  if (!src) return null;

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
    />
  );
}

function FolderCardMenu({
  anchor,
  onNewSubfolder,
  onRename,
  onChangeColor,
  onPickCover,
  onRemoveCover,
  onTogglePin,
  onDelete,
  onClose,
}: {
  anchor: MenuAnchor;
  onNewSubfolder: () => void;
  onRename: () => void;
  onChangeColor: (color: string) => void;
  onPickCover: () => void;
  onRemoveCover: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { folder } = anchor;
  const hasCover = Boolean(folder.coverImage || folder.coverFileId);
  const [customHex, setCustomHex] = useState(folder.color || '#71717a');
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: anchor.rect.bottom + 6,
    left: anchor.rect.left,
  });
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = menuRef.current;
    const width = el?.offsetWidth || 224;
    const height = el?.offsetHeight || 264;
    const pad = 12;

    // Default right-aligned to the "..." button; flip inward toward the right if near the sidebar/left edge
    let left = anchor.rect.right - width;
    const minLeft = Math.max(pad, anchor.containerLeft + 8);
    if (left < minLeft) {
      left = anchor.rect.left;
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));

    // Flip upward when close to bottom viewport edge
    let top = anchor.rect.bottom + 6;
    if (top + height > window.innerHeight - pad) {
      top = Math.max(pad, anchor.rect.top - height - 6);
    }

    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (anchor.triggerEl?.contains(target)) return;
      onClose();
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onViewportChange = () => onClose();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [anchor.triggerEl, onClose]);

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Customize folder ${folder.name}`}
      onClick={(e) => e.stopPropagation()}
      style={{ top: pos.top, left: pos.left }}
      className="animate-popover surface-popover fixed z-[9999] w-[224px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 shadow-2xl shadow-black/50"
    >
      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Folder Color
      </div>
      <div className="mb-1.5 grid grid-cols-7 gap-1 px-2">
        {FOLDER_COLOR_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.name}
            aria-label={`Color folder ${preset.name}`}
            onClick={() => onChangeColor(preset.hex)}
            className={`h-5 w-5 rounded-full border transition-transform duration-150 hover:scale-110 ${
              (folder.color ?? '#71717a').toLowerCase() === preset.hex.toLowerCase()
                ? 'border-[var(--text-heading)] ring-1 ring-[var(--border-strong)]'
                : 'border-black/25'
            }`}
            style={{ backgroundColor: preset.hex }}
          />
        ))}
      </div>
      <div className="mb-1.5 flex items-center gap-1.5 px-2">
        <input
          type="color"
          value={customHex}
          onChange={(e) => setCustomHex(e.target.value)}
          aria-label="Custom folder color"
          className="h-6 w-7 shrink-0 cursor-pointer rounded-md border border-[var(--border-subtle)] bg-transparent p-0"
        />
        <button
          type="button"
          onClick={() => {
            onChangeColor(customHex);
            onClose();
          }}
          className="motion-press flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
        >
          Apply hex
        </button>
      </div>
      <div className="my-1 border-t border-[var(--border-subtle)]" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onNewSubfolder();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
      >
        <FolderPlus className="h-3.5 w-3.5" />
        <span>New Subfolder</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onPickCover();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
      >
        <ImagePlus className="h-3.5 w-3.5" />
        <span>Set Cover Image</span>
      </button>
      {hasCover && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onRemoveCover();
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
        >
          <ImageOff className="h-3.5 w-3.5" />
          <span>Remove Cover</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onTogglePin();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
      >
        {folder.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        <span>{folder.pinned ? 'Unpin Folder' : 'Pin Folder'}</span>
      </button>
      <div className="my-1 border-t border-[var(--border-subtle)]" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onRename();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
      >
        <Pencil className="h-3.5 w-3.5" />
        <span>Rename</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDelete();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>Delete</span>
      </button>
    </div>,
    document.body
  );
}

export const HomeView = memo(function HomeView({
  folders,
  notes,
  boards,
  files = [],
  activeFolderId,
  onSelectFolder,
  onCreateFolder,
  onMoveFolder,
  onRenameFolder,
  onUpdateFolderColor,
  onUpdateFolderCover,
  onTogglePinFolder,
  onDeleteFolder,
  onCreateNoteInFolder,
  onCreateBoardInFolder,
  onOpenNote,
  onOpenBoard,
  onOpenFile,
  onMoveNoteToFolder,
  onMoveFileToFolder,
  onImportFiles,
  onNotify,
  showQuickAccess = true,
}: HomeViewProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const pendingCoverFolderIdRef = useRef<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameFallbackRef = useRef<string>('New Folder');
  const createFolderBtnRef = useRef<HTMLButtonElement>(null);
  const emptyCreateBtnRef = useRef<HTMLButtonElement>(null);
  const subfolderBtnRef = useRef<HTMLButtonElement>(null);
  const [headerCompact, setHeaderCompact] = useState(false);
  const [cropDraft, setCropDraft] = useState<{
    folderId: string;
    imageSrc: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const [newlyCreatedFolderId, setNewlyCreatedFolderId] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [surfaceFileDrag, setSurfaceFileDrag] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();
  const activeFolder = activeFolderId ? folders.find((f) => f.id === activeFolderId) ?? null : null;

  const breadcrumbs = useMemo(
    () => getFolderBreadcrumbs(folders, activeFolder?.id ?? null),
    [folders, activeFolder?.id]
  );

  const filteredFolders = useMemo(() => {
    if (normalizedQuery) {
      return sortFoldersPinnedFirst(
        folders.filter((f) => f.name.toLowerCase().includes(normalizedQuery))
      );
    }
    return sortFoldersPinnedFirst(getFolderChildren(folders, null));
  }, [folders, normalizedQuery]);

  const childSubfolders = useMemo(() => {
    if (!activeFolder) return [];
    const list = sortFoldersPinnedFirst(getFolderChildren(folders, activeFolder.id));
    if (!normalizedQuery) return list;
    return list.filter((f) => f.name.toLowerCase().includes(normalizedQuery));
  }, [folders, activeFolder, normalizedQuery]);

  const unfiledNotes = useMemo(
    () =>
      notes.filter(
        (n) =>
          n.folderId === null &&
          (!normalizedQuery ||
            n.title.toLowerCase().includes(normalizedQuery) ||
            n.content.toLowerCase().includes(normalizedQuery))
      ),
    [notes, normalizedQuery]
  );

  const unfiledFiles = useMemo(
    () =>
      files.filter(
        (f) =>
          f.folderId === null &&
          (!normalizedQuery || f.name.toLowerCase().includes(normalizedQuery))
      ),
    [files, normalizedQuery]
  );

  const folderNotes = useMemo(() => {
    if (!activeFolder) return [];
    return notes.filter(
      (n) =>
        n.folderId === activeFolder.id &&
        (!normalizedQuery ||
          n.title.toLowerCase().includes(normalizedQuery) ||
          n.content.toLowerCase().includes(normalizedQuery))
    );
  }, [activeFolder, notes, normalizedQuery]);

  const folderFiles = useMemo(() => {
    if (!activeFolder) return [];
    return files.filter(
      (f) =>
        f.folderId === activeFolder.id &&
        (!normalizedQuery || f.name.toLowerCase().includes(normalizedQuery))
    );
  }, [activeFolder, files, normalizedQuery]);

  const folderBoards = useMemo(() => {
    const targetId = activeFolder ? activeFolder.id : null;
    return boards.filter(
      (b) =>
        b.folderId === targetId &&
        (!normalizedQuery || b.title.toLowerCase().includes(normalizedQuery))
    );
  }, [activeFolder, boards, normalizedQuery]);

  const saveCoverAndSyncColor = async (
    folderId: string,
    dataUrl: string,
    fileName: string,
    mimeType: string,
    dominantColor: string
  ) => {
    try {
      // Save inline when compact, otherwise store binary blob in IndexedDB/Electron
      if (dataUrl.length <= COVER_INLINE_LIMIT_BYTES * 1.4) {
        onUpdateFolderCover?.(folderId, {
          coverImage: dataUrl,
          coverFileId: undefined,
          coverImageName: fileName,
        });
      } else {
        const res = await fetch(dataUrl);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const ext = getFileExtension(fileName) || (mimeType === 'image/png' ? 'png' : 'jpg');
        const coverFileId = createId('cover');
        await saveBinaryFile(coverFileId, `${coverFileId}.${ext}`, bytes, mimeType);
        onUpdateFolderCover?.(folderId, {
          coverImage: undefined,
          coverFileId,
          coverImageName: fileName,
        });
      }
      if (dominantColor) {
        onUpdateFolderColor(folderId, dominantColor);
      }
      onNotify?.(`Updated folder cover & synced color (${fileName})`);
    } catch {
      onNotify?.('Could not save folder cover image.');
    }
  };

  const handleCoverInputChange = async (file: File | undefined) => {
    const folderId = pendingCoverFolderIdRef.current;
    pendingCoverFolderIdRef.current = null;
    if (!file || !folderId || !onUpdateFolderCover) return;

    const ext = getFileExtension(file.name);
    if (!ALLOWED_COVER_EXTS.has(ext) && !ALLOWED_COVER_MIMES.has(file.type)) {
      onNotify?.('Unsupported cover format. Please choose a PNG, JPG, or GIF image.');
      return;
    }

    const isGif = ext === 'gif' || file.type === 'image/gif';

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });

      if (isGif) {
        // Bypass canvas re-encoding completely for animated GIFs; sample static frame only for color sync
        const dominant = await extractDominantColorFromImageSrc(dataUrl);
        if (file.size <= COVER_INLINE_LIMIT_BYTES) {
          onUpdateFolderCover(folderId, {
            coverImage: dataUrl,
            coverFileId: undefined,
            coverImageName: file.name,
          });
        } else {
          const coverFileId = createId('cover');
          const bytes = new Uint8Array(await file.arrayBuffer());
          await saveBinaryFile(coverFileId, `${coverFileId}.gif`, bytes, 'image/gif');
          onUpdateFolderCover(folderId, {
            coverImage: undefined,
            coverFileId,
            coverImageName: file.name,
          });
        }
        onUpdateFolderColor(folderId, dominant);
        onNotify?.(`Updated animated GIF cover & synced color (${file.name})`);
        return;
      }

      // Open 1.55:1 landscape cropper modal for PNG / JPG / JPEG
      setCropDraft({
        folderId,
        imageSrc: dataUrl,
        fileName: file.name,
        mimeType: file.type || (ext === 'png' ? 'image/png' : 'image/jpeg'),
      });
    } catch {
      onNotify?.('Could not read folder cover image.');
    }
  };

  const toggleFolderMenu = (folder: Folder, triggerEl: HTMLElement) => {
    if (menuAnchor?.folder.id === folder.id) {
      setMenuAnchor(null);
      return;
    }
    const containerLeft = sectionRef.current?.getBoundingClientRect().left ?? 0;
    setMenuAnchor({
      folder,
      rect: triggerEl.getBoundingClientRect(),
      containerLeft,
      triggerEl,
    });
  };

  useEffect(() => {
    if (!renamingFolderId) return;
    const raf = window.requestAnimationFrame(() => {
      const input = renameInputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [renamingFolderId]);

  useEffect(() => {
    if (!newlyCreatedFolderId) return;
    const timer = window.setTimeout(() => {
      setNewlyCreatedFolderId((cur) => (cur === newlyCreatedFolderId ? null : cur));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [newlyCreatedFolderId]);

  const startCreateFolder = (parentId: string | null) => {
    const defaultName = getNextDefaultFolderName(folders, parentId, 'New Folder');
    const created = onCreateFolder(defaultName, parentId);
    setQuery('');
    renameFallbackRef.current = created.name;
    setNewlyCreatedFolderId(created.id);
    setRenamingFolderId(created.id);
    setRenameDraft(created.name);
  };

  const startRenameFolder = (folder: Folder) => {
    renameFallbackRef.current = folder.name || 'New Folder';
    setRenamingFolderId(folder.id);
    setRenameDraft(folder.name);
  };

  const submitRename = (folderId: string) => {
    const trimmed = renameDraft.trim() || renameFallbackRef.current || 'New Folder';
    onRenameFolder(folderId, trimmed);
    setRenamingFolderId(null);
  };

  const cancelRename = () => {
    setRenamingFolderId(null);
  };

  const renderFolderCard = (folder: Folder) => {
    const subtreeIds = getSubtreeFolderIds(folders, folder.id);
    const fNotes = notes
      .filter((n) => n.folderId && subtreeIds.has(n.folderId))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const fBoards = boards.filter((b) => b.folderId && subtreeIds.has(b.folderId));
    const fFiles = files.filter((f) => f.folderId && subtreeIds.has(f.folderId));
    const directSubfolderCount = getFolderChildren(folders, folder.id).length;
    const total = fNotes.length + fBoards.length + fFiles.length;
    const sleeve = deriveFolderSleeveColors(folder.color);
    const isDrop = dropTargetId === folder.id;
    const isRenaming = renamingFolderId === folder.id;
    const isMenuOpen = menuAnchor?.folder.id === folder.id;
    const isNewlyCreated = newlyCreatedFolderId === folder.id;
    const previewNote =
      fNotes.find((n) => n.folderId === folder.id) ?? fNotes[0] ?? null;
    const previewDate = previewNote
      ? formatFolderPreviewDate(previewNote.updatedAt)
      : formatFolderPreviewDate(folder.createdAt);
    const hasCover = Boolean(folder.coverImage || folder.coverFileId);
    const countLabel =
      directSubfolderCount > 0
        ? `${total} ${total === 1 ? 'item' : 'items'} · ${directSubfolderCount} sub`
        : `${total} ${total === 1 ? 'item' : 'items'}`;

    const coverTextStyle = hasCover
      ? {
          color: '#ffffff',
          textShadow: '0 1px 3px rgba(0, 0, 0, 0.72)',
        }
      : { color: sleeve.text };
    const coverMutedStyle = hasCover
      ? {
          color: 'rgba(255, 255, 255, 0.9)',
          textShadow: '0 1px 3px rgba(0, 0, 0, 0.72)',
        }
      : { color: sleeve.mutedText };
    const actionBtnStyle = hasCover
      ? {
          backgroundColor: 'rgba(9, 9, 11, 0.56)',
          color: '#ffffff',
        }
      : {
          backgroundColor: sleeve.isLightBase
            ? 'rgba(0, 0, 0, 0.08)'
            : 'rgba(255, 255, 255, 0.14)',
          color: sleeve.text,
        };

    return (
      <div
        key={folder.id}
        draggable={!isRenaming}
        onDragStart={(e) => {
          if (isRenaming) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.setData('text/folio-folder-id', folder.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        className={`group relative pb-5 pt-1 ${isNewlyCreated ? 'animate-folder-in' : ''}`}
        onDragOver={(e) => {
          if (
            e.dataTransfer.types.includes('text/folio-note-id') ||
            e.dataTransfer.types.includes('text/folio-file-id') ||
            e.dataTransfer.types.includes('text/folio-folder-id') ||
            e.dataTransfer.types.includes('Files')
          ) {
            e.preventDefault();
            e.stopPropagation();
            setDropTargetId(folder.id);
          }
        }}
        onDragLeave={() => setDropTargetId((cur) => (cur === folder.id ? null : cur))}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropTargetId(null);
          setSurfaceFileDrag(false);
          const draggedFolderId = e.dataTransfer.getData('text/folio-folder-id');
          if (draggedFolderId) {
            if (canMoveFolder(folders, draggedFolderId, folder.id)) {
              onMoveFolder?.(draggedFolderId, folder.id);
            } else {
              onNotify?.('Cannot move a folder into itself or one of its subfolders.');
            }
            return;
          }
          const draggedNoteId = e.dataTransfer.getData('text/folio-note-id');
          if (draggedNoteId) {
            onMoveNoteToFolder(draggedNoteId, folder.id);
            return;
          }
          const draggedFileId = e.dataTransfer.getData('text/folio-file-id');
          if (draggedFileId) {
            onMoveFileToFolder?.(draggedFileId, folder.id);
            return;
          }
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onImportFiles?.(e.dataTransfer.files, folder.id);
          }
        }}
      >
        {/* Layered Folder Sleeve Silhouette */}
        <div
          className={`relative aspect-[1.22/1] w-full select-none ${
            isDrop ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-canvas)] rounded-[15px]' : ''
          }`}
        >
          {/* Back Folder Tab & Sleeve */}
          <svg
            viewBox="0 0 240 196"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path
              d="M0,16 Q0,0 16,0 L86,0 Q100,0 109,11 L119,21 Q126,28 138,28 L224,28 Q240,28 240,44 L240,180 Q240,196 224,196 L16,196 Q0,196 0,180 Z"
              fill={sleeve.tabBack}
            />
          </svg>

          {/* Peeking Inner Note Card (rises gently on hover as flap slides down) */}
          <div
            aria-hidden="true"
            className="folder-sleeve-paper pointer-events-none absolute inset-x-3 top-[16px] bottom-5 z-10 overflow-hidden rounded-t-[10px] rounded-b-[8px] border border-black/5 bg-white px-3.5 pt-2 pb-4 text-zinc-800 shadow-sm dark:border-white/5 dark:bg-[#1e1e22] dark:text-zinc-200"
          >
            <div className="truncate font-mono text-[9.5px] font-medium leading-[1.4] text-zinc-500 dark:text-zinc-400">
              {previewDate}
            </div>
            <div className="mt-0.5 truncate py-0.5 text-[11.5px] font-semibold leading-[1.5]">
              {previewNote ? previewNote.title || 'Untitled' : 'Empty folder'}
            </div>
            {previewNote && (
              <p className="mt-0.5 line-clamp-2 text-[10px] leading-[1.4] text-zinc-500 dark:text-zinc-400">
                {getNoteSnippet(previewNote)}
              </p>
            )}
          </div>

          {/* Front Folder Flap (slides downward smoothly on hover to reveal the inner note card) */}
          <div
            role="button"
            tabIndex={0}
            aria-label={`Open folder ${folder.name}`}
            onClick={() => {
              if (!isRenaming) onSelectFolder(folder.id);
            }}
            onKeyDown={(e) => {
              if (isRenaming) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectFolder(folder.id);
              }
            }}
            style={
              hasCover
                ? { backgroundColor: sleeve.base }
                : {
                    background: `linear-gradient(180deg, ${sleeve.flapTop} 0%, ${sleeve.flapBottom} 100%)`,
                  }
            }
            className="folder-sleeve-flap absolute inset-x-0 bottom-0 z-20 flex h-[76%] cursor-pointer flex-col justify-between overflow-hidden rounded-[15px] p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {hasCover && <FolderCoverImage folder={folder} />}

            {/* Top Row: Folder Name + Count (Left) | Customize & More Icons (Right) */}
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                {isRenaming ? (
                  <input
                    ref={renameInputRef}
                    type="text"
                    value={renameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => submitRename(folder.id)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitRename(folder.id);
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelRename();
                      }
                    }}
                    aria-label="Folder name"
                    className="w-full rounded-md border border-white/40 bg-black/25 px-1.5 py-0.5 text-[13px] font-semibold leading-[1.5] text-white placeholder:text-white/60 focus:border-white focus:outline-none"
                  />
                ) : (
                  <div
                    title="Double-click to rename"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRenameFolder(folder);
                    }}
                    style={coverTextStyle}
                    className="truncate py-0.5 text-[13.5px] font-semibold leading-[1.5] tracking-tight"
                  >
                    {folder.name}
                  </div>
                )}
                <div
                  style={coverMutedStyle}
                  className="mt-0.5 truncate font-mono text-[10.5px] font-medium tabular-nums"
                >
                  {countLabel}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {folder.pinned && (
                  <span
                    data-testid={`folder-pin-badge-${folder.id}`}
                    title="Pinned folder"
                    aria-label="Pinned folder"
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-black/55 text-white shadow-sm backdrop-blur-xs"
                  >
                    <Pin className="h-3 w-3 fill-current" />
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFolderMenu(folder, e.currentTarget);
                  }}
                  aria-label={`Customize color and cover for ${folder.name}`}
                  title="Customize color & cover"
                  style={actionBtnStyle}
                  className="flex h-6 w-6 items-center justify-center rounded-md transition-transform duration-150 hover:scale-105"
                >
                  <Palette className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFolderMenu(folder, e.currentTarget);
                  }}
                  aria-label={`Folder options for ${folder.name}`}
                  aria-expanded={isMenuOpen}
                  title="More actions"
                  style={actionBtnStyle}
                  className="flex h-6 w-6 items-center justify-center rounded-md transition-transform duration-150 hover:scale-105"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Home folders dashboard"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setSurfaceFileDrag(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setSurfaceFileDrag(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        setSurfaceFileDrag(false);
        setDropTargetId(null);
        onImportFiles?.(e.dataTransfer.files, activeFolder?.id ?? null);
      }}
      className={`animate-pane relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        surfaceFileDrag ? 'ring-1 ring-inset ring-[var(--border-strong)]' : ''
      }`}
    >
      {/* Hidden input strictly allowing PNG, JPG, and animated GIF covers */}
      <input
        ref={coverInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          void handleCoverInputChange(picked);
        }}
      />
      {/* Top Toolbar (unified 8px / rounded-lg geometry, compacts smoothly on scroll) */}
      <header
        className={`compact-header surface-header flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 ${
          headerCompact ? 'py-1.5' : 'py-3'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {activeFolder ? (
            <nav aria-label="Folder breadcrumbs" className="flex min-w-0 items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => onSelectFolder(activeFolder.parentId ?? null)}
                aria-label="Go up one folder"
                title="Go up"
                className="motion-press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-heading)] hover:bg-[var(--bg-hover)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSelectFolder(null)}
                className="rounded-md px-1.5 py-1 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
              >
                Home
              </button>
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={crumb.id} className="flex min-w-0 items-center gap-1.5">
                    <span className="text-[var(--text-faint)]">/</span>
                    <button
                      type="button"
                      onClick={() => onSelectFolder(crumb.id)}
                      className={`inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-colors hover:bg-[var(--bg-hover)] ${
                        isLast
                          ? 'font-semibold text-[var(--text-heading)]'
                          : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: crumb.color || '#71717a' }}
                      />
                      <span className="truncate max-w-[140px]">{crumb.name}</span>
                    </button>
                  </div>
                );
              })}
            </nav>
          ) : (
            <button
              ref={createFolderBtnRef}
              type="button"
              onClick={() => startCreateFolder(null)}
              className="motion-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create new folder</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-faint)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search folders, notes & boards…"
              aria-label="Search folders, notes, and boards"
              className="h-8 w-52 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-8 pr-3 text-xs text-[var(--text-heading)] placeholder:text-[var(--text-faint)] transition-colors duration-150 focus:border-[var(--border-strong)] focus:outline-none sm:w-64"
            />
          </div>
        </div>
      </header>

      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          const next = e.currentTarget.scrollTop > 48;
          if (next !== headerCompact) setHeaderCompact(next);
        }}
        className="flex-1 overflow-y-auto px-5 py-6 sm:px-7"
      >
        {/* Drill-Down Inside a Folder */}
        {activeFolder ? (
          <div className="space-y-7">
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={subfolderBtnRef}
                type="button"
                onClick={() => startCreateFolder(activeFolder.id)}
                className="motion-press inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-heading)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>New Subfolder</span>
              </button>
              <button
                type="button"
                onClick={() => onCreateNoteInFolder(activeFolder.id)}
                className="motion-press inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-heading)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>New Note</span>
              </button>
              <button
                type="button"
                onClick={() => onCreateBoardInFolder(activeFolder.id)}
                className="motion-press inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-heading)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>New Board</span>
              </button>
            </div>

            {childSubfolders.length > 0 && (
              <div>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Subfolders ({childSubfolders.length})
                </h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(224px,1fr))] gap-6">
                  {childSubfolders.map((sub) => renderFolderCard(sub))}
                </div>
              </div>
            )}

            {childSubfolders.length === 0 &&
            folderNotes.length === 0 &&
            folderBoards.length === 0 &&
            folderFiles.length === 0 ? (
              <div className="surface-card flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16 text-center">
                <FileText className="mb-2.5 h-8 w-8 text-[var(--text-faint)]" />
                <p className="text-sm font-medium text-[var(--text-secondary)]">
                  This folder is empty
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Create a subfolder, note, or board, or drag documents (PDF, DOCX, XLSX, images) here.
                </p>
              </div>
            ) : folderNotes.length > 0 || folderBoards.length > 0 || folderFiles.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {folderBoards.map((board) => (
                  <button
                    key={board.id}
                    type="button"
                    onClick={() => onOpenBoard(board.id)}
                    className="motion-lift surface-card group flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left"
                  >
                    <div className="flex h-28 items-center justify-center border-b border-[var(--border-subtle)] bg-[var(--bg-code)]">
                      <LayoutGrid className="h-7 w-7 text-[var(--text-secondary)] opacity-80 transition-transform duration-150 group-hover:scale-110" />
                    </div>
                    <div className="p-3">
                      <div className="truncate text-sm font-semibold text-[var(--text-heading)]">
                        {board.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                        Board · {board.items.length} items
                      </div>
                    </div>
                  </button>
                ))}
                {folderFiles.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/folio-file-id', file.id);
                    }}
                    onClick={(e) => onOpenFile?.(file.id, e.ctrlKey || e.metaKey)}
                    className="motion-lift surface-card flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex shrink-0 items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-active)] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-[var(--text-secondary)]">
                        {getFileBadgeLabel(file.ext)}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-faint)] tabular-nums">
                        {formatFileSize(file.size)}
                      </span>
                    </div>
                    <div className="truncate text-sm font-semibold text-[var(--text-heading)]">
                      {file.name}
                    </div>
                  </button>
                ))}
                {folderNotes.map((note) => (
                  <button
                    key={note.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/folio-note-id', note.id);
                    }}
                    onClick={(e) => onOpenNote(note.id, e.ctrlKey || e.metaKey)}
                    className="motion-lift surface-card flex flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <div className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-[var(--text-heading)]">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                      <span className="truncate">{note.title}</span>
                    </div>
                    <p className="line-clamp-3 text-xs leading-relaxed text-[var(--text-muted)]">
                      {getNoteSnippet(note)}
                    </p>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-9">
            {/* Stacked Folders Grid */}
            <div>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Folders ({filteredFolders.length})
                </h2>
              </div>

              {filteredFolders.length === 0 ? (
                <div className="surface-card flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] py-14 text-center">
                  <FolderPlus className="mb-2.5 h-8 w-8 text-[var(--text-faint)]" />
                  <p className="text-sm font-medium text-[var(--text-secondary)]">
                    No folders yet
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Create color-coded folders to stack your notes and boards neatly.
                  </p>
                  <button
                    ref={emptyCreateBtnRef}
                    type="button"
                    onClick={() => startCreateFolder(null)}
                    className="motion-press mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Create your first folder</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(224px,1fr))] gap-6">
                  {filteredFolders.map((folder) => renderFolderCard(folder))}
                </div>
              )}
            </div>

            {/* Unfiled Boards, Files & Notes (controlled by Settings → Show Quick Access on Home) */}
            {showQuickAccess && (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Quick Access Notes, Boards & Files ({unfiledNotes.length + folderBoards.length + unfiledFiles.length})
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onCreateNoteInFolder(null)}
                      className="motion-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <span>New Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onCreateBoardInFolder(null)}
                      className="motion-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                    >
                      <LayoutGrid className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <span>New Board</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {folderBoards.map((board) => (
                    <button
                      key={board.id}
                      type="button"
                      onClick={() => onOpenBoard(board.id)}
                      className="motion-lift surface-card flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:bg-[var(--bg-hover)]"
                    >
                      <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-[var(--text-heading)]">
                        <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                        <span className="truncate">{board.title}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        Infinite Board · {board.items.length} items
                      </span>
                    </button>
                  ))}
                  {unfiledFiles.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/folio-file-id', file.id);
                      }}
                      onClick={(e) => onOpenFile?.(file.id, e.ctrlKey || e.metaKey)}
                      className="motion-lift surface-card flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:bg-[var(--bg-hover)]"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex shrink-0 items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-active)] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-[var(--text-secondary)]">
                          {getFileBadgeLabel(file.ext)}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--text-faint)] tabular-nums">
                          {formatFileSize(file.size)}
                        </span>
                      </div>
                      <div className="truncate text-sm font-semibold text-[var(--text-heading)]">
                        {file.name}
                      </div>
                    </button>
                  ))}
                  {unfiledNotes.map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/folio-note-id', note.id);
                      }}
                      onClick={(e) => onOpenNote(note.id, e.ctrlKey || e.metaKey)}
                      className="motion-lift surface-card flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:bg-[var(--bg-hover)]"
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-[var(--text-heading)]">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                        <span className="truncate">{note.title}</span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                        {getNoteSnippet(note)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {menuAnchor && (
        <FolderCardMenu
          anchor={menuAnchor}
          onNewSubfolder={() => {
            const pid = menuAnchor.folder.id;
            onSelectFolder(pid);
            startCreateFolder(pid);
          }}
          onRename={() => startRenameFolder(menuAnchor.folder)}
          onChangeColor={(hex) => onUpdateFolderColor(menuAnchor.folder.id, hex)}
          onPickCover={() => {
            pendingCoverFolderIdRef.current = menuAnchor.folder.id;
            coverInputRef.current?.click();
          }}
          onRemoveCover={() => {
            onUpdateFolderCover?.(menuAnchor.folder.id, null);
          }}
          onTogglePin={() => {
            onTogglePinFolder?.(menuAnchor.folder.id);
          }}
          onDelete={() => onDeleteFolder(menuAnchor.folder.id)}
          onClose={() => setMenuAnchor(null)}
        />
      )}
      <BackToTopButton scrollRef={scrollContainerRef} />

      <FolderCoverCropperModal
        open={Boolean(cropDraft)}
        imageSrc={cropDraft?.imageSrc ?? ''}
        fileName={cropDraft?.fileName ?? ''}
        mimeType={cropDraft?.mimeType ?? 'image/png'}
        onCancel={() => setCropDraft(null)}
        onApply={(dataUrl, dominantColor) => {
          if (!cropDraft) return;
          const { folderId, fileName, mimeType } = cropDraft;
          setCropDraft(null);
          void saveCoverAndSyncColor(folderId, dataUrl, fileName, mimeType, dominantColor);
        }}
      />
    </section>
  );
});
