import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from 'react';
import {
  ArrowRight,
  ArrowUpToLine,
  ArrowDownToLine,
  Brush,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  ExternalLink,
  FileText,
  Folder as FolderIcon,
  Frame,
  Highlighter,
  ImagePlus,
  Lock,
  Magnet,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Search,
  Shapes,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Unlock,
  WandSparkles,
  X,
} from 'lucide-react';
import type {
  Board,
  BoardArrow,
  BoardBackground,
  BoardBorderStyle,
  BoardChecklistEntry,
  BoardFillMode,
  BoardItem,
  BoardPoint,
  BoardShapeKind,
  BoardStroke,
  BoardTool,
  Folder,
  Note,
} from '../types/vault';
import { BOARD_BACKGROUNDS } from '../utils/boards';
import {
  bringItemToFront,
  buildBoardSvgString,
  computeAlignmentGuides,
  computeBoardBounds,
  computeFitViewport,
  duplicateBoardItem,
  getItemsInFrame,
  getStrokeSvgPath,
  sendItemToBack,
  SNAP_GRID_SIZE,
  snapValue,
  type AlignmentGuide,
} from '../utils/boardHelpers';

interface BoardViewProps {
  board: Board;
  allBoards: Board[];
  folders: Folder[];
  notes: Note[];
  onUpdateBoard: (board: Board) => void;
  onCreateBoard: () => void;
  onSelectBoard: (boardId: string) => void;
  onDeleteBoard: (boardId: string) => void;
  onUpdateNoteContent: (noteId: string, content: string) => void;
  onOpenNoteFullScreen: (noteId: string) => void;
  onNotify?: (message: string) => void;
}

interface LaserPoint {
  x: number;
  y: number;
  t: number;
}

interface LaserTrail {
  id: number;
  points: LaserPoint[];
}

const STROKE_COLORS = ['#fafafa', '#27272a', '#a1a1aa', '#38bdf8', '#34d399', '#facc15', '#fb7185'];
const STICKY_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#ddd6fe', '#fed7aa'];
const LASER_TTL_MS = 780;

function compressImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return resolve(null);
      if (file.type === 'image/gif') return resolve(src);
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(src);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.onerror = () => resolve(null);
      img.src = src;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function makeChecklistEntry(text = ''): BoardChecklistEntry {
  return {
    id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    done: false,
  };
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 170;
}

function sortBoardItems(items: BoardItem[]): BoardItem[] {
  return [...items].sort((a, b) => {
    const aOrder = (a.kind === 'frame' ? -1000 : 0) + (a.zIndex ?? 0);
    const bOrder = (b.kind === 'frame' ? -1000 : 0) + (b.zIndex ?? 0);
    return aOrder - bOrder;
  });
}

export const BoardView = memo(function BoardView({
  board,
  allBoards,
  folders,
  notes,
  onUpdateBoard,
  onCreateBoard,
  onSelectBoard,
  onDeleteBoard,
  onUpdateNoteContent,
  onOpenNoteFullScreen,
  onNotify,
}: BoardViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const notePickerRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const laserIdRef = useRef(0);
  const draftRectRef = useRef<{
    kind: 'shape' | 'frame';
    startX: number;
    startY: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const [tool, setTool] = useState<BoardTool>('select');
  const [strokeColor, setStrokeColor] = useState('#fafafa');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [shapeKind, setShapeKind] = useState<BoardShapeKind>('rectangle');
  const [fillMode, setFillMode] = useState<BoardFillMode>('tinted');
  const [borderStyle, setBorderStyle] = useState<BoardBorderStyle>('solid');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [notePickerOpen, setNotePickerOpen] = useState(false);
  const [noteSearch, setNoteSearch] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);

  const [historyPast, setHistoryPast] = useState<Board[]>([]);
  const [historyFuture, setHistoryFuture] = useState<Board[]>([]);

  const [activeStroke, setActiveStroke] = useState<BoardStroke | null>(null);
  const [activeArrow, setActiveArrow] = useState<BoardArrow | null>(null);
  const [draftRect, setDraftRect] = useState<{
    kind: 'shape' | 'frame';
    startX: number;
    startY: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const [laserTrails, setLaserTrails] = useState<LaserTrail[]>([]);
  const [laserTick, setLaserTick] = useState(() => Date.now());
  const activeLaserIdRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 960, height: 600 });

  const interactionRef = useRef<{
    mode: 'pan' | 'drag' | 'resize' | 'rotate';
    startX: number;
    startY: number;
    itemId?: string;
    initialX?: number;
    initialY?: number;
    initialW?: number;
    initialH?: number;
    initialRot?: number;
    frameChildren?: Array<{ id: string; x: number; y: number }>;
    didMove?: boolean;
  } | null>(null);

  // Keep canvas size updated for Fit-All & Minimap
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      setViewportSize({ width: Math.max(100, el.clientWidth), height: Math.max(100, el.clientHeight) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    if (!notePickerOpen && !exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notePickerOpen && !notePickerRef.current?.contains(target)) {
        setNotePickerOpen(false);
      }
      if (exportMenuOpen && !exportMenuRef.current?.contains(target)) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [notePickerOpen, exportMenuOpen]);

  // Smoothly fade laser pointer trails and prune expired points
  useEffect(() => {
    if (laserTrails.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLaserTick(now);
      setLaserTrails((prev) =>
        prev
          .map((trail) => ({
            ...trail,
            points: trail.points.filter((p) => now - p.t < LASER_TTL_MS),
          }))
          .filter((trail) => trail.points.length > 0)
      );
    }, 32);
    return () => window.clearInterval(timer);
  }, [laserTrails.length]);

  const sortedItems = useMemo(() => sortBoardItems(board.items), [board.items]);

  const selectedItem = useMemo(
    () => board.items.find((i) => i.id === selectedItemId) ?? null,
    [board.items, selectedItemId]
  );

  const notesById = useMemo(() => {
    const map = new Map<string, Note>();
    for (const n of notes) map.set(n.id, n);
    return map;
  }, [notes]);

  const filteredPickerNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return notes
      .filter((n) => !q || n.title.toLowerCase().includes(q))
      .slice(0, 24);
  }, [notes, noteSearch]);

  const pushSnapshot = useCallback(
    (nextBoard: Board) => {
      setHistoryPast((prev) => [...prev.slice(-24), board]);
      setHistoryFuture([]);
      onUpdateBoard({ ...nextBoard, updatedAt: Date.now() });
    },
    [board, onUpdateBoard]
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const prev = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [board, ...f.slice(0, 24)]);
    onUpdateBoard(prev);
  }, [board, historyPast, onUpdateBoard]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-24), board]);
    onUpdateBoard(next);
  }, [board, historyFuture, onUpdateBoard]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): BoardPoint => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const { x: vx, y: vy, zoom } = board.viewport;
      return {
        x: (clientX - rect.left - vx) / zoom,
        y: (clientY - rect.top - vy) / zoom,
      };
    },
    [board.viewport]
  );

  const handleFitAll = useCallback(() => {
    const bounds = computeBoardBounds(board);
    if (!bounds) {
      onUpdateBoard({ ...board, viewport: { x: 0, y: 0, zoom: 1 } });
      return;
    }
    const nextViewport = computeFitViewport(bounds, viewportSize.width, viewportSize.height, 64);
    onUpdateBoard({ ...board, viewport: nextViewport });
  }, [board, onUpdateBoard, viewportSize.height, viewportSize.width]);

  const handleZoomToFrame = useCallback(
    (frame: BoardItem) => {
      const nextViewport = computeFitViewport(
        {
          minX: frame.x,
          minY: frame.y,
          maxX: frame.x + frame.width,
          maxY: frame.y + frame.height,
          width: frame.width,
          height: frame.height,
        },
        viewportSize.width,
        viewportSize.height,
        48
      );
      onUpdateBoard({ ...board, viewport: nextViewport });
    },
    [board, onUpdateBoard, viewportSize.height, viewportSize.width]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedItem) return;
    const copy = duplicateBoardItem(selectedItem);
    pushSnapshot({ ...board, items: [...board.items, copy] });
    setSelectedItemId(copy.id);
    onNotify?.('Duplicated item');
  }, [board, onNotify, pushSnapshot, selectedItem]);

  const handleBringToFront = useCallback(() => {
    if (!selectedItemId) return;
    pushSnapshot({ ...board, items: bringItemToFront(board.items, selectedItemId) });
  }, [board, pushSnapshot, selectedItemId]);

  const handleSendToBack = useCallback(() => {
    if (!selectedItemId) return;
    pushSnapshot({ ...board, items: sendItemToBack(board.items, selectedItemId) });
  }, [board, pushSnapshot, selectedItemId]);

  const handleToggleLock = useCallback(() => {
    if (!selectedItem) return;
    const nextLocked = !selectedItem.locked;
    pushSnapshot({
      ...board,
      items: board.items.map((i) =>
        i.id === selectedItem.id ? { ...i, locked: nextLocked } : i
      ),
    });
    if (nextLocked && editingItemId === selectedItem.id) {
      setEditingItemId(null);
    }
  }, [board, editingItemId, pushSnapshot, selectedItem]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedItemId) return;
    pushSnapshot({
      ...board,
      items: board.items.filter((i) => i.id !== selectedItemId),
    });
    setSelectedItemId(null);
    setEditingItemId(null);
  }, [board, pushSnapshot, selectedItemId]);

  const spawnVaultNoteCard = useCallback(
    (noteId: string, worldPos?: BoardPoint) => {
      const targetNote = notesById.get(noteId);
      if (!targetNote) return;
      const rect = containerRef.current?.getBoundingClientRect();
      const center =
        worldPos ??
        screenToWorld(
          (rect?.left ?? 0) + (rect?.width ?? 600) / 2,
          (rect?.top ?? 0) + (rect?.height ?? 400) / 2
        );
      const item: BoardItem = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'note',
        noteId: targetNote.id,
        label: targetNote.title,
        x: Math.round(center.x - 140),
        y: Math.round(center.y - 110),
        width: 280,
        height: 220,
      };
      pushSnapshot({ ...board, items: [...board.items, item] });
      setSelectedItemId(item.id);
      setTool('select');
      setNotePickerOpen(false);
      setNoteSearch('');
      onNotify?.(`Embedded "${targetNote.title}"`);
    },
    [board, notesById, onNotify, pushSnapshot, screenToWorld]
  );

  // Keyboard shortcuts for Board canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (inField) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'd' && selectedItem) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault();
        handleFitAll();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if (!mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setTool('laser');
        return;
      }
      if (!mod && e.key.toLowerCase() === 'v') {
        setTool('select');
        return;
      }
      if (!mod && e.key.toLowerCase() === 'f') {
        setTool('frame');
        return;
      }
      if (e.key === 'Escape') {
        setTool('select');
        setSelectedItemId(null);
        setEditingItemId(null);
        setNotePickerOpen(false);
        setExportMenuOpen(false);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItemId) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleDeleteSelected, handleDuplicateSelected, handleFitAll, selectedItem, selectedItemId]);

  const addImageData = useCallback(
    async (file: File, worldPos?: BoardPoint) => {
      if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
        onNotify?.('Only PNG, JPG, WEBP, and GIF images are supported.');
        return;
      }
      const dataUrl = await compressImageFile(file);
      if (!dataUrl) {
        onNotify?.('Could not read pasted image.');
        return;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      const center =
        worldPos ??
        screenToWorld(
          (rect?.left ?? 0) + (rect?.width ?? 600) / 2,
          (rect?.top ?? 0) + (rect?.height ?? 400) / 2
        );
      const item: BoardItem = {
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'image',
        x: Math.round(center.x - 140),
        y: Math.round(center.y - 100),
        width: 280,
        height: 200,
        imageDataUrl: dataUrl,
        imageAlt: file.name || 'Pasted image',
      };
      pushSnapshot({ ...board, items: [...board.items, item] });
      setSelectedItemId(item.id);
      setTool('select');
    },
    [board, onNotify, pushSnapshot, screenToWorld]
  );

  // Clipboard image paste inside board
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!containerRef.current?.contains(document.activeElement) && document.activeElement !== document.body) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const clip of Array.from(items)) {
        if (clip.type.startsWith('image/')) {
          const file = clip.getAsFile();
          if (file) {
            e.preventDefault();
            void addImageData(file);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addImageData]);

  const handleExportSvg = () => {
    const svg = buildBoardSvgString(board, notes);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(board.title || 'board').replace(/[^\w-]+/g, '_')}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
    onNotify?.('Exported board as SVG');
  };

  const handleExportPng = () => {
    const svg = buildBoardSvgString(board, notes);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.width * scale);
      canvas.height = Math.max(1, img.height * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pngUrl = URL.createObjectURL(pngBlob);
            const anchor = document.createElement('a');
            anchor.href = pngUrl;
            anchor.download = `${(board.title || 'board').replace(/[^\w-]+/g, '_')}.png`;
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            URL.revokeObjectURL(pngUrl);
            onNotify?.('Exported board as PNG');
          }
          URL.revokeObjectURL(svgUrl);
        }, 'image/png');
      } else {
        URL.revokeObjectURL(svgUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(svgUrl);
      onNotify?.('Could not export board as PNG.');
    };
    img.src = svgUrl;
    setExportMenuOpen(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    const noteId = e.dataTransfer.getData('text/folio-note-id');
    if (noteId) {
      e.preventDefault();
      e.stopPropagation();
      spawnVaultNoteCard(noteId, screenToWorld(e.clientX, e.clientY));
      return;
    }
    const file = e.dataTransfer.files?.[0];
    if (file) {
      e.preventDefault();
      e.stopPropagation();
      void addImageData(file, screenToWorld(e.clientX, e.clientY));
    }
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = Math.max(0.25, Math.min(3, board.viewport.zoom * factor));
      const scale = nextZoom / board.viewport.zoom;
      onUpdateBoard({
        ...board,
        viewport: {
          zoom: nextZoom,
          x: mouseX - (mouseX - board.viewport.x) * scale,
          y: mouseY - (mouseY - board.viewport.y) * scale,
        },
      });
    } else {
      onUpdateBoard({
        ...board,
        viewport: {
          ...board.viewport,
          x: board.viewport.x - e.deltaX,
          y: board.viewport.y - e.deltaY,
        },
      });
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button === 1 || spacePressed) {
      e.preventDefault();
      interactionRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        initialX: board.viewport.x,
        initialY: board.viewport.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);

    if (tool === 'laser') {
      const id = ++laserIdRef.current;
      activeLaserIdRef.current = id;
      const now = Date.now();
      setLaserTick(now);
      setLaserTrails((prev) => [...prev, { id, points: [{ x: pt.x, y: pt.y, t: now }] }]);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'pen' || tool === 'marker' || tool === 'highlighter') {
      const width =
        tool === 'highlighter' ? strokeWidth * 5 : tool === 'marker' ? strokeWidth * 2 : strokeWidth;
      setActiveStroke({
        id: `stroke-${Date.now()}`,
        tool,
        color: strokeColor,
        width,
        points: [pt],
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'arrow') {
      setActiveArrow({
        id: `arrow-${Date.now()}`,
        fromX: pt.x,
        fromY: pt.y,
        toX: pt.x,
        toY: pt.y,
        color: strokeColor,
        width: Math.max(2, strokeWidth),
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'shape' || tool === 'frame') {
      const nextDraft = {
        kind: tool,
        startX: pt.x,
        startY: pt.y,
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
      };
      draftRectRef.current = nextDraft;
      setDraftRect(nextDraft);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'eraser') {
      const hitRadius = 18 / board.viewport.zoom;
      const nextStrokes = board.strokes.filter(
        (s) => !s.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < hitRadius)
      );
      const nextArrows = board.arrows.filter((a) => {
        const midX = (a.fromX + a.toX) / 2;
        const midY = (a.fromY + a.toY) / 2;
        return (
          Math.hypot(a.fromX - pt.x, a.fromY - pt.y) > hitRadius &&
          Math.hypot(a.toX - pt.x, a.toY - pt.y) > hitRadius &&
          Math.hypot(midX - pt.x, midY - pt.y) > hitRadius
        );
      });
      if (nextStrokes.length !== board.strokes.length || nextArrows.length !== board.arrows.length) {
        pushSnapshot({ ...board, strokes: nextStrokes, arrows: nextArrows });
      }
      return;
    }

    if (tool === 'sticky' || tool === 'text' || tool === 'checklist') {
      const item: BoardItem =
        tool === 'sticky'
          ? {
              id: `sticky-${Date.now()}`,
              kind: 'sticky',
              x: snapEnabled ? snapValue(pt.x - 95) : pt.x - 95,
              y: snapEnabled ? snapValue(pt.y - 75) : pt.y - 75,
              width: 190,
              height: 150,
              text: 'New note…',
              color: STICKY_COLORS[board.items.length % STICKY_COLORS.length],
              textColor: '#1f2937',
              fontSize: 14,
            }
          : tool === 'checklist'
            ? {
                id: `checklist-${Date.now()}`,
                kind: 'checklist',
                label: 'Checklist',
                x: snapEnabled ? snapValue(pt.x - 120) : pt.x - 120,
                y: snapEnabled ? snapValue(pt.y - 90) : pt.y - 90,
                width: 240,
                height: 185,
                checklist: [
                  makeChecklistEntry('First task'),
                  makeChecklistEntry('Second task'),
                ],
              }
            : {
                id: `text-${Date.now()}`,
                kind: 'text',
                x: snapEnabled ? snapValue(pt.x - 70) : pt.x - 70,
                y: snapEnabled ? snapValue(pt.y - 20) : pt.y - 20,
                width: 180,
                height: 48,
                text: 'Text label',
                textColor: board.background === 'paper' ? '#1f2937' : '#f8fafc',
                fontSize: 16,
              };
      pushSnapshot({ ...board, items: [...board.items, item] });
      setSelectedItemId(item.id);
      if (tool !== 'checklist') setEditingItemId(item.id);
      setTool('select');
      return;
    }

    setSelectedItemId(null);
    setEditingItemId(null);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activeLaserIdRef.current !== null) {
      const pt = screenToWorld(e.clientX, e.clientY);
      const now = Date.now();
      const trailId = activeLaserIdRef.current;
      setLaserTick(now);
      setLaserTrails((prev) =>
        prev.map((tr) =>
          tr.id === trailId ? { ...tr, points: [...tr.points, { x: pt.x, y: pt.y, t: now }] } : tr
        )
      );
      return;
    }

    const inter = interactionRef.current;
    if (inter?.mode === 'pan') {
      onUpdateBoard({
        ...board,
        viewport: {
          ...board.viewport,
          x: (inter.initialX ?? 0) + (e.clientX - inter.startX),
          y: (inter.initialY ?? 0) + (e.clientY - inter.startY),
        },
      });
      return;
    }

    if (inter?.itemId) {
      const dx = (e.clientX - inter.startX) / board.viewport.zoom;
      const dy = (e.clientY - inter.startY) / board.viewport.zoom;
      inter.didMove = inter.didMove || Math.abs(dx) > 1 || Math.abs(dy) > 1;
      const target = board.items.find((i) => i.id === inter.itemId);
      if (!target) return;

      if (inter.mode === 'drag') {
        let nextX = (inter.initialX ?? 0) + dx;
        let nextY = (inter.initialY ?? 0) + dy;

        if (snapEnabled) {
          const others = board.items.filter(
            (other) =>
              other.id !== target.id &&
              !(inter.frameChildren ?? []).some((c) => c.id === other.id)
          );
          const aligned = computeAlignmentGuides(
            { x: nextX, y: nextY, width: target.width, height: target.height },
            others
          );
          setAlignmentGuides(aligned.guides);
          nextX = aligned.guides.some((g) => g.axis === 'x') ? aligned.x : snapValue(nextX);
          nextY = aligned.guides.some((g) => g.axis === 'y') ? aligned.y : snapValue(nextY);
        } else {
          setAlignmentGuides([]);
        }

        const appliedDx = nextX - (inter.initialX ?? 0);
        const appliedDy = nextY - (inter.initialY ?? 0);
        const childMap = new Map((inter.frameChildren ?? []).map((c) => [c.id, c]));

        const nextItems = board.items.map((item) => {
          if (item.id === target.id) {
            return { ...item, x: nextX, y: nextY };
          }
          const child = childMap.get(item.id);
          if (child) {
            return { ...item, x: child.x + appliedDx, y: child.y + appliedDy };
          }
          return item;
        });
        onUpdateBoard({ ...board, items: nextItems });
        return;
      }

      if (inter.mode === 'resize') {
        const minW = target.kind === 'frame' ? 180 : 64;
        const minH = target.kind === 'frame' ? 120 : 40;
        let nextW = Math.max(minW, (inter.initialW ?? 120) + dx);
        let nextH = Math.max(minH, (inter.initialH ?? 80) + dy);
        if (snapEnabled) {
          nextW = Math.max(minW, snapValue(nextW));
          nextH = Math.max(minH, snapValue(nextH));
        }
        onUpdateBoard({
          ...board,
          items: board.items.map((item) =>
            item.id === target.id ? { ...item, width: nextW, height: nextH } : item
          ),
        });
        return;
      }

      if (inter.mode === 'rotate') {
        onUpdateBoard({
          ...board,
          items: board.items.map((item) =>
            item.id === target.id
              ? { ...item, rotation: Math.round((inter.initialRot ?? 0) + dx * 0.7) }
              : item
          ),
        });
        return;
      }
    }

    if (draftRectRef.current) {
      const pt = screenToWorld(e.clientX, e.clientY);
      const nextDraft = {
        ...draftRectRef.current,
        x: Math.min(draftRectRef.current.startX, pt.x),
        y: Math.min(draftRectRef.current.startY, pt.y),
        width: Math.abs(pt.x - draftRectRef.current.startX),
        height: Math.abs(pt.y - draftRectRef.current.startY),
      };
      draftRectRef.current = nextDraft;
      setDraftRect(nextDraft);
      return;
    }

    if (activeStroke) {
      const pt = screenToWorld(e.clientX, e.clientY);
      setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
      return;
    }

    if (activeArrow) {
      const pt = screenToWorld(e.clientX, e.clientY);
      setActiveArrow((prev) => (prev ? { ...prev, toX: pt.x, toY: pt.y } : null));
    }
  };

  const handlePointerUp = () => {
    activeLaserIdRef.current = null;
    if (interactionRef.current) {
      interactionRef.current = null;
      setAlignmentGuides([]);
    }
    const completedDraft = draftRectRef.current;
    if (completedDraft) {
      draftRectRef.current = null;
      const isClick = completedDraft.width < 12 && completedDraft.height < 12;
      if (completedDraft.kind === 'frame') {
        const w = isClick ? 420 : Math.max(180, completedDraft.width);
        const h = isClick ? 300 : Math.max(120, completedDraft.height);
        const rawX = isClick ? completedDraft.startX - w / 2 : completedDraft.x;
        const rawY = isClick ? completedDraft.startY - h / 2 : completedDraft.y;
        const frame: BoardItem = {
          id: `frame-${Date.now()}`,
          kind: 'frame',
          label: 'Section Frame',
          x: snapEnabled ? snapValue(rawX) : rawX,
          y: snapEnabled ? snapValue(rawY) : rawY,
          width: w,
          height: h,
          color: strokeColor,
        };
        pushSnapshot({ ...board, items: [...board.items, frame] });
        setSelectedItemId(frame.id);
      } else {
        const defaultW = shapeKind === 'circle' || shapeKind === 'diamond' ? 120 : 160;
        const defaultH =
          shapeKind === 'circle' || shapeKind === 'diamond' ? 120 : shapeKind === 'pill' ? 56 : 100;
        const w = isClick ? defaultW : Math.max(56, completedDraft.width);
        const h = isClick ? defaultH : Math.max(40, completedDraft.height);
        const rawX = isClick ? completedDraft.startX - w / 2 : completedDraft.x;
        const rawY = isClick ? completedDraft.startY - h / 2 : completedDraft.y;
        const shape: BoardItem = {
          id: `shape-${Date.now()}`,
          kind: 'shape',
          shapeKind,
          fillMode,
          borderStyle,
          color: strokeColor,
          x: snapEnabled ? snapValue(rawX) : rawX,
          y: snapEnabled ? snapValue(rawY) : rawY,
          width: w,
          height: h,
          text: '',
        };
        pushSnapshot({ ...board, items: [...board.items, shape] });
        setSelectedItemId(shape.id);
      }
      setDraftRect(null);
      setTool('select');
    }
    if (activeStroke) {
      pushSnapshot({ ...board, strokes: [...board.strokes, activeStroke] });
      setActiveStroke(null);
    }
    if (activeArrow) {
      if (Math.hypot(activeArrow.toX - activeArrow.fromX, activeArrow.toY - activeArrow.fromY) > 10) {
        pushSnapshot({ ...board, arrows: [...board.arrows, activeArrow] });
      }
      setActiveArrow(null);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (tool !== 'select') return;
    if ((e.target as HTMLElement).closest('[data-board-item="true"]')) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    const item: BoardItem = {
      id: `sticky-${Date.now()}`,
      kind: 'sticky',
      x: snapEnabled ? snapValue(pt.x - 95) : pt.x - 95,
      y: snapEnabled ? snapValue(pt.y - 75) : pt.y - 75,
      width: 190,
      height: 140,
      text: '',
      color: STICKY_COLORS[board.items.length % STICKY_COLORS.length],
      textColor: '#1f2937',
      fontSize: 14,
    };
    pushSnapshot({ ...board, items: [...board.items, item] });
    setSelectedItemId(item.id);
    setEditingItemId(item.id);
  };

  const updateItem = (itemId: string, updater: (item: BoardItem) => BoardItem) => {
    onUpdateBoard({
      ...board,
      items: board.items.map((i) => (i.id === itemId ? updater(i) : i)),
      updatedAt: Date.now(),
    });
  };

  const bgClass = useMemo(() => {
    const bg: BoardBackground = board.background;
    if (bg === 'blueprint') return 'board-bg-blueprint';
    if (bg === 'dots') return 'board-bg-dots';
    if (bg === 'grid') return 'board-bg-grid';
    if (bg === 'paper') return 'board-bg-paper';
    return 'bg-[var(--bg-canvas)]';
  }, [board.background]);

  const bgSize =
    board.background === 'blueprint'
      ? `${80 * board.viewport.zoom}px ${80 * board.viewport.zoom}px, ${80 * board.viewport.zoom}px ${80 * board.viewport.zoom}px, ${SNAP_GRID_SIZE * board.viewport.zoom}px ${SNAP_GRID_SIZE * board.viewport.zoom}px, ${SNAP_GRID_SIZE * board.viewport.zoom}px ${SNAP_GRID_SIZE * board.viewport.zoom}px`
      : `${24 * board.viewport.zoom}px ${24 * board.viewport.zoom}px`;

  const zoomPercent = Math.round(board.viewport.zoom * 100);

  const toolButtons: Array<{ id: BoardTool; label: string; icon: typeof MousePointer2 }> = [
    { id: 'select', label: 'Select / Move (V)', icon: MousePointer2 },
    { id: 'shape', label: 'Smart Shapes', icon: Shapes },
    { id: 'frame', label: 'Section Frame (F)', icon: Frame },
    { id: 'sticky', label: 'Sticky Note', icon: StickyNote },
    { id: 'checklist', label: 'Checklist Card', icon: CheckSquare },
    { id: 'text', label: 'Text Box', icon: Type },
    { id: 'arrow', label: 'Arrow Connector', icon: ArrowRight },
    { id: 'pen', label: 'Pen', icon: PenTool },
    { id: 'marker', label: 'Marker', icon: Brush },
    { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
    { id: 'laser', label: 'Laser Pointer (L)', icon: WandSparkles },
  ];

  // Minimap coordinate mapping
  const minimapWidth = 176;
  const minimapHeight = 118;
  const minimapData = useMemo(() => {
    const viewMinX = -board.viewport.x / board.viewport.zoom;
    const viewMinY = -board.viewport.y / board.viewport.zoom;
    const viewW = viewportSize.width / board.viewport.zoom;
    const viewH = viewportSize.height / board.viewport.zoom;
    const contentBounds = computeBoardBounds(board);
    const minX = Math.min(viewMinX, contentBounds?.minX ?? viewMinX) - 120;
    const minY = Math.min(viewMinY, contentBounds?.minY ?? viewMinY) - 120;
    const maxX = Math.max(viewMinX + viewW, contentBounds?.maxX ?? viewMinX + viewW) + 120;
    const maxY = Math.max(viewMinY + viewH, contentBounds?.maxY ?? viewMinY + viewH) + 120;
    const spanW = Math.max(200, maxX - minX);
    const spanH = Math.max(150, maxY - minY);
    const scale = Math.min(minimapWidth / spanW, minimapHeight / spanH);
    const offsetX = (minimapWidth - spanW * scale) / 2;
    const offsetY = (minimapHeight - spanH * scale) / 2;
    return { minX, minY, scale, offsetX, offsetY, viewMinX, viewMinY, viewW, viewH };
  }, [board, viewportSize.height, viewportSize.width]);

  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldX = (mx - minimapData.offsetX) / minimapData.scale + minimapData.minX;
    const worldY = (my - minimapData.offsetY) / minimapData.scale + minimapData.minY;
    onUpdateBoard({
      ...board,
      viewport: {
        ...board.viewport,
        x: viewportSize.width / 2 - worldX * board.viewport.zoom,
        y: viewportSize.height / 2 - worldY * board.viewport.zoom,
      },
    });
  };

  // Compute screen coordinates for Floating Selection Contextual Toolbar
  const selectionToolbarStyle = useMemo(() => {
    if (!selectedItem || editingItemId === selectedItem.id) return null;
    const screenX = (selectedItem.x + selectedItem.width / 2) * board.viewport.zoom + board.viewport.x;
    const screenY = selectedItem.y * board.viewport.zoom + board.viewport.y;
    const top = Math.max(12, screenY - (selectedItem.kind === 'frame' ? 46 : 72));
    const left = Math.max(120, Math.min(viewportSize.width - 120, screenX));
    return { left, top };
  }, [board.viewport.x, board.viewport.y, board.viewport.zoom, editingItemId, selectedItem, viewportSize.width]);

  return (
    <section
      aria-label="Infinite board canvas"
      className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
    >
      {/* Top Board Toolbar */}
      <header className="surface-header @container z-20 flex h-11 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[var(--border-subtle)] px-3">
        <div className="flex shrink-0 items-center gap-2">
          <select
            value={board.id}
            onChange={(e) => onSelectBoard(e.target.value)}
            aria-label="Select board"
            className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-xs font-medium text-[var(--text-heading)] focus:border-[var(--border-strong)] focus:outline-none"
          >
            {allBoards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={board.title}
            onChange={(e) => onUpdateBoard({ ...board, title: e.target.value, updatedAt: Date.now() })}
            aria-label="Board title"
            className="hidden w-28 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-semibold text-[var(--text-heading)] hover:border-[var(--border-subtle)] focus:border-[var(--border-strong)] focus:outline-none @[900px]:block"
          />

          <button
            type="button"
            onClick={onCreateBoard}
            title="Create new board"
            className="motion-press inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span>New</span>
          </button>

          {/* Insert Vault Note Picker */}
          <div ref={notePickerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNotePickerOpen((v) => !v)}
              aria-expanded={notePickerOpen}
              title="Insert live editable Markdown note onto board"
              className="motion-press inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
            >
              <FileText className="h-3 w-3 shrink-0" />
              <span className="hidden whitespace-nowrap @[820px]:inline">Insert Vault Note</span>
              <span className="whitespace-nowrap @[820px]:hidden">Note</span>
            </button>
          </div>

          {/* Folder assignment */}
          <div className="hidden shrink-0 items-center gap-1 @[1080px]:flex">
            <FolderIcon className="h-3.5 w-3.5 text-[var(--text-faint)]" />
            <select
              value={board.folderId ?? ''}
              onChange={(e) =>
                onUpdateBoard({
                  ...board,
                  folderId: e.target.value || null,
                  updatedAt: Date.now(),
                })
              }
              aria-label="Assign board to folder"
              className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[11px] text-[var(--text-secondary)] focus:border-[var(--border-strong)] focus:outline-none"
            >
              <option value="">No Folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Snap-to-Grid & Alignment Guides Toggle */}
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            aria-pressed={snapEnabled}
            aria-label="Snap"
            title="Snap"
            className={`inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2 @[960px]:px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
              snapEnabled
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-heading)]'
            }`}
          >
            <Magnet className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden @[960px]:inline whitespace-nowrap">Snap</span>
          </button>

          {/* Background Picker */}
          <select
            value={board.background}
            onChange={(e) =>
              onUpdateBoard({
                ...board,
                background: e.target.value as BoardBackground,
                updatedAt: Date.now(),
              })
            }
            aria-label="Canvas background style"
            className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-secondary)] focus:border-[var(--border-strong)] focus:outline-none"
          >
            {BOARD_BACKGROUNDS.map((bg) => (
              <option key={bg.id} value={bg.id}>
                {bg.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleUndo}
            disabled={historyPast.length === 0}
            aria-label="Undo board action"
            title="Undo"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyFuture.length === 0}
            aria-label="Redo board action"
            title="Redo"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          {/* Zoom Badge + Fit All to Screen (Shift+1) */}
          <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <button
              type="button"
              onClick={() =>
                onUpdateBoard({
                  ...board,
                  viewport: { ...board.viewport, zoom: Math.max(0.25, board.viewport.zoom - 0.15) },
                })
              }
              aria-label="Zoom out"
              className="flex h-7 w-6 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateBoard({ ...board, viewport: { x: 0, y: 0, zoom: 1 } })}
              title="Reset zoom to 100%"
              className="min-w-[40px] px-1 font-mono text-[11px] font-medium text-[var(--text-heading)] tabular-nums"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateBoard({
                  ...board,
                  viewport: { ...board.viewport, zoom: Math.min(3, board.viewport.zoom + 0.15) },
                })
              }
              aria-label="Zoom in"
              className="flex h-7 w-6 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleFitAll}
              aria-label="Fit all to screen"
              title="Fit all to screen (Shift+1)"
              className="flex h-7 w-7 items-center justify-center border-l border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          </div>

          {/* Export PNG / SVG Dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              aria-expanded={exportMenuOpen}
              aria-label="Export board"
              title="Export board as PNG or SVG"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
            >
              <Download className="h-3 w-3" />
              <span className="hidden sm:inline">Export</span>
            </button>
          </div>

          {allBoards.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteBoard(board.id)}
              aria-label="Delete board"
              title="Delete current board"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Vault Note Picker Popover (positioned below top bar so it never clips inside overflow-x-auto header) */}
      {notePickerOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="animate-popover surface-popover absolute left-3 top-12 z-[9995] w-72 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl shadow-black/55 sm:left-48"
        >
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
            <input
              type="text"
              autoFocus
              value={noteSearch}
              onChange={(e) => setNoteSearch(e.target.value)}
              placeholder="Search vault notes..."
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-heading)] placeholder:text-[var(--text-faint)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setNotePickerOpen(false)}
              className="rounded p-0.5 text-[var(--text-faint)] hover:text-[var(--text-heading)]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {filteredPickerNotes.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-[var(--text-faint)]">
                No matching notes
              </div>
            ) : (
              filteredPickerNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => spawnVaultNoteCard(n.id)}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
                  <span className="truncate">{n.title}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Export Menu Popover */}
      {exportMenuOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="animate-popover surface-popover absolute right-3 top-12 z-[9995] w-44 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1 shadow-2xl shadow-black/55"
        >
          <button
            type="button"
            onClick={handleExportPng}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-heading)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Export as PNG</span>
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[var(--text-heading)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Export as SVG</span>
          </button>
        </div>
      )}

      {/* Infinite Canvas Area */}
      <div
        ref={containerRef}
        tabIndex={0}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={handleDrop}
        style={{
          backgroundSize: board.background === 'theme' ? undefined : bgSize,
          backgroundPosition: `${board.viewport.x}px ${board.viewport.y}px`,
          cursor: spacePressed
            ? 'grab'
            : tool === 'select'
              ? 'default'
              : tool === 'eraser'
                ? 'cell'
                : 'crosshair',
        }}
        className={`relative min-h-0 flex-1 overflow-hidden select-none focus:outline-none ${bgClass}`}
      >
        {/* Floating Left Tool Palette */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="surface-popover absolute left-3 top-3 z-20 flex flex-col gap-0.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-xl"
        >
          {toolButtons.map((tb) => {
            const Icon = tb.icon;
            const active = tool === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => setTool(tb.id)}
                aria-label={tb.label}
                aria-pressed={active}
                title={tb.label}
                className={`motion-press flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}

          <label
            title="Upload image onto board"
            className="motion-press flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void addImageData(file);
                e.target.value = '';
              }}
            />
          </label>

          {/* Color & Stroke Controls */}
          <div className="my-1 border-t border-[var(--border-subtle)]" />
          <div className="flex flex-col items-center gap-1 py-0.5">
            {STROKE_COLORS.slice(0, 5).map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setStrokeColor(hex)}
                aria-label={`Stroke color ${hex}`}
                className={`h-3.5 w-3.5 rounded-full border transition-transform hover:scale-110 ${
                  strokeColor === hex ? 'border-white ring-2 ring-[var(--accent)]' : 'border-black/30'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={strokeWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            title={`Stroke thickness: ${strokeWidth}px`}
            className="folio-slider mx-auto my-0.5 w-7"
          />
        </div>

        {/* Shape Options Sub-Bar (shown when Smart Shape tool or a Shape item is active) */}
        {(tool === 'shape' || selectedItem?.kind === 'shape') && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="animate-spell-pop surface-popover absolute left-[60px] top-3 z-20 flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-1.5 text-[11px] shadow-xl"
          >
            {(
              [
                { id: 'rectangle', label: 'Rect', icon: Square },
                { id: 'circle', label: 'Circle', icon: Circle },
                { id: 'diamond', label: 'Diamond', icon: Diamond },
                { id: 'pill', label: 'Pill', icon: Minus },
              ] as const
            ).map((s) => {
              const Icon = s.icon;
              const current = selectedItem?.kind === 'shape' ? selectedItem.shapeKind ?? 'rectangle' : shapeKind;
              const active = current === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setShapeKind(s.id);
                    if (selectedItem?.kind === 'shape') {
                      updateItem(selectedItem.id, (i) => ({ ...i, shapeKind: s.id }));
                    }
                  }}
                  title={s.label}
                  className={`flex h-6 items-center gap-1 rounded px-1.5 ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{s.label}</span>
                </button>
              );
            })}
            <span className="h-4 w-px bg-[var(--border-subtle)]" />
            {(['solid', 'tinted', 'outline'] as const).map((fm) => {
              const current = selectedItem?.kind === 'shape' ? selectedItem.fillMode ?? 'tinted' : fillMode;
              return (
                <button
                  key={fm}
                  type="button"
                  onClick={() => {
                    setFillMode(fm);
                    if (selectedItem?.kind === 'shape') {
                      updateItem(selectedItem.id, (i) => ({ ...i, fillMode: fm }));
                    }
                  }}
                  className={`rounded px-1.5 py-0.5 capitalize ${
                    current === fm
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {fm}
                </button>
              );
            })}
            <span className="h-4 w-px bg-[var(--border-subtle)]" />
            {(['solid', 'dashed'] as const).map((bs) => {
              const current = selectedItem?.kind === 'shape' ? selectedItem.borderStyle ?? 'solid' : borderStyle;
              return (
                <button
                  key={bs}
                  type="button"
                  onClick={() => {
                    setBorderStyle(bs);
                    if (selectedItem?.kind === 'shape') {
                      updateItem(selectedItem.id, (i) => ({ ...i, borderStyle: bs }));
                    }
                  }}
                  className={`rounded px-1.5 py-0.5 capitalize ${
                    current === bs
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {bs}
                </button>
              );
            })}
          </div>
        )}

        {/* Floating Selection Contextual Toolbar */}
        {selectedItem && selectionToolbarStyle && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              left: `${selectionToolbarStyle.left}px`,
              top: `${selectionToolbarStyle.top}px`,
              transform: 'translateX(-50%)',
            }}
            role="toolbar"
            aria-label="Selection actions"
            className="animate-board-toolbar surface-popover absolute z-30 flex items-center gap-0.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-1 shadow-2xl shadow-black/50"
          >
            <button
              type="button"
              onClick={handleDuplicateSelected}
              title="Duplicate (Ctrl+D)"
              aria-label="Duplicate item"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleBringToFront}
              title="Bring to front"
              aria-label="Bring to front"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              <ArrowUpToLine className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSendToBack}
              title="Send to back"
              aria-label="Send to back"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleLock}
              title={selectedItem.locked ? 'Unlock position' : 'Lock position'}
              aria-label={selectedItem.locked ? 'Unlock item' : 'Lock item'}
              className={`flex h-7 w-7 items-center justify-center rounded-md ${
                selectedItem.locked
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
              }`}
            >
              {selectedItem.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            {selectedItem.kind === 'frame' && (
              <button
                type="button"
                onClick={() => handleZoomToFrame(selectedItem)}
                title="Zoom to frame"
                aria-label="Zoom to frame"
                className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <Maximize2 className="h-3 w-3" />
                <span>Zoom</span>
              </button>
            )}
            {selectedItem.kind === 'note' && selectedItem.noteId && (
              <button
                type="button"
                onClick={() => onOpenNoteFullScreen(selectedItem.noteId!)}
                title="Open note full-screen"
                aria-label="Open note full-screen"
                className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open</span>
              </button>
            )}
            <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="Delete (Del)"
              aria-label="Delete item"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Transformed World Layer */}
        <div
          style={{
            transform: `translate(${board.viewport.x}px, ${board.viewport.y}px) scale(${board.viewport.zoom})`,
            transformOrigin: '0 0',
          }}
          className="pointer-events-none absolute inset-0"
        >
          {/* SVG Layer for Strokes, Arrows, Alignment Guides & Laser Pointer */}
          <svg
            className="pointer-events-none absolute left-0 top-0 overflow-visible"
            width="1"
            height="1"
          >
            <defs>
              <marker
                id="folio-arrow-head"
                markerWidth="10"
                markerHeight="7"
                refX="9"
                refY="3.5"
                orient="auto"
              >
                <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />
              </marker>
            </defs>

            {/* Magnetic Alignment Guides */}
            {alignmentGuides.map((g, idx) =>
              g.axis === 'x' ? (
                <line
                  key={`gx-${idx}`}
                  x1={g.position}
                  y1={g.start}
                  x2={g.position}
                  y2={g.end}
                  stroke="#38bdf8"
                  strokeWidth={1 / board.viewport.zoom}
                  strokeDasharray={`${5 / board.viewport.zoom} ${4 / board.viewport.zoom}`}
                />
              ) : (
                <line
                  key={`gy-${idx}`}
                  x1={g.start}
                  y1={g.position}
                  x2={g.end}
                  y2={g.position}
                  stroke="#38bdf8"
                  strokeWidth={1 / board.viewport.zoom}
                  strokeDasharray={`${5 / board.viewport.zoom} ${4 / board.viewport.zoom}`}
                />
              )
            )}

            {board.strokes.map((s) => (
              <path
                key={s.id}
                d={getStrokeSvgPath(s.points)}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={s.tool === 'highlighter' ? 0.35 : 0.95}
              />
            ))}
            {activeStroke && (
              <path
                d={getStrokeSvgPath(activeStroke.points)}
                fill="none"
                stroke={activeStroke.color}
                strokeWidth={activeStroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={activeStroke.tool === 'highlighter' ? 0.35 : 0.95}
              />
            )}
            {[...board.arrows, ...(activeArrow ? [activeArrow] : [])].map((a) => (
              <line
                key={a.id}
                x1={a.fromX}
                y1={a.fromY}
                x2={a.toX}
                y2={a.toY}
                stroke={a.color}
                color={a.color}
                strokeWidth={a.width}
                markerEnd="url(#folio-arrow-head)"
                strokeLinecap="round"
              />
            ))}

            {/* Temporary Fading Laser Pointer Trails */}
            {laserTrails.map((trail) =>
              trail.points.slice(1).map((pt, idx) => {
                const prev = trail.points[idx];
                const age = Math.max(0, laserTick - pt.t);
                const alpha = Math.max(0, 1 - age / LASER_TTL_MS);
                return (
                  <g key={`${trail.id}-${idx}`}>
                    <line
                      x1={prev.x}
                      y1={prev.y}
                      x2={pt.x}
                      y2={pt.y}
                      stroke="#ef4444"
                      strokeOpacity={alpha * 0.45}
                      strokeWidth={(8 / board.viewport.zoom) * alpha + 2}
                      strokeLinecap="round"
                    />
                    <line
                      x1={prev.x}
                      y1={prev.y}
                      x2={pt.x}
                      y2={pt.y}
                      stroke="#ffffff"
                      strokeOpacity={alpha * 0.95}
                      strokeWidth={(2.5 / board.viewport.zoom) * alpha + 0.8}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })
            )}
          </svg>

          {/* Draft Shape / Frame Preview */}
          {draftRect && draftRect.width > 4 && draftRect.height > 4 && (
            <div
              style={{
                left: draftRect.x,
                top: draftRect.y,
                width: draftRect.width,
                height: draftRect.height,
                borderRadius: draftRect.kind === 'frame' ? 10 : shapeKind === 'pill' ? 999 : shapeKind === 'circle' ? '50%' : 8,
              }}
              className="pointer-events-none absolute border-2 border-dashed border-[var(--text-heading)]/65 bg-[var(--text-heading)]/10"
            />
          )}

          {/* Sorted Items Layer (Frames underneath -> Shapes, Stickies, Checklists, Notes, Images, Text) */}
          {sortedItems.map((item) => {
            const isSelected = selectedItemId === item.id;
            const isEditing = editingItemId === item.id;

            const startItemDrag = (e: ReactPointerEvent<HTMLElement>) => {
              if (tool !== 'select') return;
              e.stopPropagation();
              setSelectedItemId(item.id);
              if (item.locked || isEditing) return;
              const frameChildren =
                item.kind === 'frame'
                  ? getItemsInFrame(board.items, item).map((c) => ({ id: c.id, x: c.x, y: c.y }))
                  : undefined;
              interactionRef.current = {
                mode: 'drag',
                startX: e.clientX,
                startY: e.clientY,
                itemId: item.id,
                initialX: item.x,
                initialY: item.y,
                frameChildren,
              };
              containerRef.current?.setPointerCapture(e.pointerId);
            };

            const renderSelectionHandles = () =>
              isSelected && !item.locked ? (
                <>
                  <button
                    type="button"
                    aria-label="Resize item"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      interactionRef.current = {
                        mode: 'resize',
                        startX: e.clientX,
                        startY: e.clientY,
                        itemId: item.id,
                        initialW: item.width,
                        initialH: item.height,
                      };
                      containerRef.current?.setPointerCapture(e.pointerId);
                    }}
                    className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[var(--accent)] shadow"
                  />
                  {item.kind !== 'frame' && (
                    <button
                      type="button"
                      aria-label="Rotate item"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        interactionRef.current = {
                          mode: 'rotate',
                          startX: e.clientX,
                          startY: e.clientY,
                          itemId: item.id,
                          initialRot: item.rotation ?? 0,
                        };
                        containerRef.current?.setPointerCapture(e.pointerId);
                      }}
                      className="absolute -top-6 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border border-white bg-[var(--accent)] text-[var(--accent-fg)] shadow"
                    >
                      <RotateCw className="h-2.5 w-2.5" />
                    </button>
                  )}
                </>
              ) : null;

            // Section / Group Frame
            if (item.kind === 'frame') {
              const stroke = item.color || '#71717a';
              return (
                <div
                  key={item.id}
                  data-board-item="true"
                  onPointerDown={startItemDrag}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: item.height,
                    borderColor: stroke,
                  }}
                  className={`pointer-events-auto absolute rounded-[10px] border border-dashed bg-[var(--bg-surface)]/25 ${
                    isSelected ? 'ring-2 ring-[var(--accent)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-dashed border-[var(--border-subtle)] px-2.5 py-1.5">
                    {isEditing ? (
                      <input
                        autoFocus
                        type="text"
                        value={item.label ?? ''}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => updateItem(item.id, (i) => ({ ...i, label: e.target.value }))}
                        onBlur={() => setEditingItemId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setEditingItemId(null);
                        }}
                        className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--text-heading)] focus:outline-none"
                      />
                    ) : (
                      <span
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingItemId(item.id);
                        }}
                        className="truncate text-xs font-semibold text-[var(--text-heading)]"
                      >
                        {item.label || 'Section Frame'}
                      </span>
                    )}
                    <div className="flex shrink-0 items-center gap-1">
                      {item.locked && <Lock className="h-3 w-3 text-[var(--text-faint)]" />}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => handleZoomToFrame(item)}
                        title="Zoom to frame"
                        className="flex h-5 items-center gap-1 rounded px-1.5 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                      >
                        <Maximize2 className="h-2.5 w-2.5" />
                        <span>Zoom</span>
                      </button>
                    </div>
                  </div>
                  {renderSelectionHandles()}
                </div>
              );
            }

            // Smart Shape
            if (item.kind === 'shape') {
              const sColor = item.color || '#fafafa';
              const sFillMode = item.fillMode ?? 'tinted';
              const sKind = item.shapeKind ?? 'rectangle';
              const sDash = item.borderStyle === 'dashed' ? '8 5' : undefined;
              const fillOpacity = sFillMode === 'solid' ? 0.94 : sFillMode === 'outline' ? 0 : 0.16;
              const textInk =
                sFillMode === 'solid'
                  ? isLightHex(sColor)
                    ? '#09090b'
                    : '#ffffff'
                  : board.background === 'paper'
                    ? '#18181b'
                    : '#fafafa';

              return (
                <div
                  key={item.id}
                  data-board-item="true"
                  onPointerDown={startItemDrag}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedItemId(item.id);
                    if (!item.locked) setEditingItemId(item.id);
                  }}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: item.height,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  }}
                  className={`pointer-events-auto absolute flex items-center justify-center ${
                    isSelected ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-transparent rounded-lg' : ''
                  }`}
                >
                  <svg
                    viewBox={`0 0 ${item.width} ${item.height}`}
                    className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                  >
                    {sKind === 'circle' ? (
                      <ellipse
                        cx={item.width / 2}
                        cy={item.height / 2}
                        rx={Math.max(1, item.width / 2 - 1)}
                        ry={Math.max(1, item.height / 2 - 1)}
                        fill={sColor}
                        fillOpacity={fillOpacity}
                        stroke={sColor}
                        strokeWidth={2}
                        strokeDasharray={sDash}
                      />
                    ) : sKind === 'diamond' ? (
                      <polygon
                        points={`${item.width / 2},1 ${item.width - 1},${item.height / 2} ${item.width / 2},${item.height - 1} 1,${item.height / 2}`}
                        fill={sColor}
                        fillOpacity={fillOpacity}
                        stroke={sColor}
                        strokeWidth={2}
                        strokeDasharray={sDash}
                      />
                    ) : (
                      <rect
                        x={1}
                        y={1}
                        width={Math.max(1, item.width - 2)}
                        height={Math.max(1, item.height - 2)}
                        rx={sKind === 'pill' ? Math.min(item.width, item.height) / 2 : 8}
                        fill={sColor}
                        fillOpacity={fillOpacity}
                        stroke={sColor}
                        strokeWidth={2}
                        strokeDasharray={sDash}
                      />
                    )}
                  </svg>
                  <div className="relative z-10 flex w-full items-center justify-center px-3 text-center">
                    {isEditing ? (
                      <input
                        autoFocus
                        type="text"
                        value={item.text ?? ''}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => updateItem(item.id, (i) => ({ ...i, text: e.target.value }))}
                        onBlur={() => setEditingItemId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setEditingItemId(null);
                        }}
                        style={{ color: textInk }}
                        className="w-full bg-transparent text-center text-xs font-medium focus:outline-none"
                      />
                    ) : (
                      <span style={{ color: textInk }} className="truncate text-xs font-medium">
                        {item.text || ''}
                      </span>
                    )}
                  </div>
                  {renderSelectionHandles()}
                </div>
              );
            }

            // Embedded Live Vault Note Card
            if (item.kind === 'note') {
              const linkedNote = item.noteId ? notesById.get(item.noteId) : undefined;
              return (
                <div
                  key={item.id}
                  data-board-item="true"
                  onPointerDown={startItemDrag}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: item.height,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  }}
                  className={`pointer-events-auto absolute flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl shadow-black/35 ${
                    isSelected ? 'ring-2 ring-[var(--accent)]' : ''
                  }`}
                >
                  <div
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (linkedNote) onOpenNoteFullScreen(linkedNote.id);
                    }}
                    className="flex h-8 shrink-0 items-center justify-between gap-2 rounded-t-lg border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <FileText className="h-3 w-3 shrink-0 text-[var(--text-faint)]" />
                      <span className="truncate text-[11px] font-semibold text-[var(--text-heading)]">
                        {linkedNote?.title ?? item.label ?? 'Missing Note'}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.locked && <Lock className="h-3 w-3 text-[var(--text-faint)]" />}
                      {linkedNote && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onOpenNoteFullScreen(linkedNote.id)}
                          title="Open note full-screen"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  {linkedNote ? (
                    <textarea
                      value={linkedNote.content}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedItemId(item.id);
                      }}
                      onChange={(e) => onUpdateNoteContent(linkedNote.id, e.target.value)}
                      spellCheck={false}
                      className="min-h-0 flex-1 resize-none overflow-y-auto bg-transparent p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)] focus:outline-none"
                    />
                  ) : (
                    <div className="flex flex-1 items-center justify-center p-3 text-center text-[11px] text-[var(--text-faint)]">
                      This note was deleted from the vault.
                    </div>
                  )}
                  {renderSelectionHandles()}
                </div>
              );
            }

            // Checklist / To-Do Card
            if (item.kind === 'checklist') {
              const entries = item.checklist ?? [];
              const doneCount = entries.filter((c) => c.done).length;
              return (
                <div
                  key={item.id}
                  data-board-item="true"
                  onPointerDown={startItemDrag}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: item.height,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  }}
                  className={`pointer-events-auto absolute flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl shadow-black/35 ${
                    isSelected ? 'ring-2 ring-[var(--accent)]' : ''
                  }`}
                >
                  <div className="flex h-8 shrink-0 items-center justify-between gap-2 rounded-t-lg border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5">
                    <input
                      type="text"
                      value={item.label ?? 'Checklist'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) => updateItem(item.id, (i) => ({ ...i, label: e.target.value }))}
                      className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold text-[var(--text-heading)] focus:outline-none"
                    />
                    <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      {doneCount}/{entries.length}
                    </span>
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
                    {entries.map((entry) => (
                      <div key={entry.id} className="group flex items-center gap-1.5">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() =>
                            updateItem(item.id, (i) => ({
                              ...i,
                              checklist: (i.checklist ?? []).map((c) =>
                                c.id === entry.id ? { ...c, done: !c.done } : c
                              ),
                            }))
                          }
                          aria-label={entry.done ? 'Mark incomplete' : 'Mark complete'}
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            entry.done
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'border-[var(--border-strong)] bg-[var(--bg-input)]'
                          }`}
                        >
                          {entry.done && <Check className="h-2.5 w-2.5" />}
                        </button>
                        <input
                          type="text"
                          value={entry.text}
                          onPointerDown={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            updateItem(item.id, (i) => ({
                              ...i,
                              checklist: (i.checklist ?? []).map((c) =>
                                c.id === entry.id ? { ...c, text: e.target.value } : c
                              ),
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              updateItem(item.id, (i) => ({
                                ...i,
                                checklist: [...(i.checklist ?? []), makeChecklistEntry('')],
                              }));
                            }
                          }}
                          className={`min-w-0 flex-1 bg-transparent text-[11px] focus:outline-none ${
                            entry.done
                              ? 'text-[var(--text-faint)] line-through'
                              : 'text-[var(--text-heading)]'
                          }`}
                        />
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() =>
                            updateItem(item.id, (i) => ({
                              ...i,
                              checklist: (i.checklist ?? []).filter((c) => c.id !== entry.id),
                            }))
                          }
                          aria-label="Remove checklist item"
                          className="rounded p-0.5 text-[var(--text-faint)] opacity-0 transition-opacity hover:text-[var(--text-heading)] group-hover:opacity-100"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        updateItem(item.id, (i) => ({
                          ...i,
                          checklist: [...(i.checklist ?? []), makeChecklistEntry('')],
                        }))
                      }
                      className="mt-1 inline-flex items-center gap-1 self-start rounded px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add item</span>
                    </button>
                  </div>
                  {renderSelectionHandles()}
                </div>
              );
            }

            // Sticky Note, Text Box, Image
            return (
              <div
                key={item.id}
                data-board-item="true"
                onPointerDown={startItemDrag}
                onDoubleClick={(e) => {
                  if (item.kind === 'image') return;
                  e.stopPropagation();
                  setSelectedItemId(item.id);
                  if (!item.locked) setEditingItemId(item.id);
                }}
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.width,
                  height: item.height,
                  transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                  backgroundColor: item.kind === 'sticky' ? item.color || '#fef08a' : 'transparent',
                  color: item.textColor || '#1f2937',
                }}
                className={`pointer-events-auto absolute flex flex-col ${
                  item.kind === 'sticky'
                    ? 'rounded-lg p-3 shadow-lg shadow-black/25'
                    : item.kind === 'image'
                      ? 'overflow-hidden rounded-lg shadow-lg shadow-black/30'
                      : 'px-1.5 py-0.5'
                } ${isSelected ? 'ring-2 ring-[var(--accent)]' : ''}`}
              >
                {item.locked && (
                  <span className="absolute right-1.5 top-1.5 rounded bg-black/40 p-0.5 text-white">
                    <Lock className="h-2.5 w-2.5" />
                  </span>
                )}
                {item.kind === 'image' && item.imageDataUrl ? (
                  <img
                    src={item.imageDataUrl}
                    alt={item.imageAlt || 'Board image'}
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain"
                  />
                ) : isEditing ? (
                  <textarea
                    autoFocus
                    value={item.text ?? ''}
                    onChange={(e) =>
                      updateItem(item.id, (i) => ({ ...i, text: e.target.value }))
                    }
                    onBlur={() => setEditingItemId(null)}
                    style={{ fontSize: item.fontSize ?? 14, color: item.textColor }}
                    className="h-full w-full resize-none bg-transparent leading-snug focus:outline-none"
                  />
                ) : (
                  <div
                    style={{ fontSize: item.fontSize ?? 14 }}
                    className="h-full w-full overflow-hidden whitespace-pre-wrap break-words leading-snug"
                  >
                    {item.text || 'Double-click to edit'}
                  </div>
                )}

                {renderSelectionHandles()}
              </div>
            );
          })}
        </div>

        {/* Collapsible Translucent Minimap (bottom-right) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="surface-popover absolute bottom-3 right-3 z-20 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]/90 shadow-xl backdrop-blur-sm"
        >
          <div className="flex h-7 items-center justify-between gap-2 px-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              <MapIcon className="h-3 w-3" />
              <span>Map</span>
            </span>
            <button
              type="button"
              onClick={() => setMinimapOpen((v) => !v)}
              aria-label={minimapOpen ? 'Collapse minimap' : 'Expand minimap'}
              className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              {minimapOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
            </button>
          </div>
          {minimapOpen && (
            <svg
              width={minimapWidth}
              height={minimapHeight}
              onClick={handleMinimapClick}
              role="img"
              aria-label="Board minimap"
              className="block cursor-pointer border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70"
            >
              {sortedItems.map((it) => (
                <rect
                  key={`mm-${it.id}`}
                  x={(it.x - minimapData.minX) * minimapData.scale + minimapData.offsetX}
                  y={(it.y - minimapData.minY) * minimapData.scale + minimapData.offsetY}
                  width={Math.max(3, it.width * minimapData.scale)}
                  height={Math.max(2, it.height * minimapData.scale)}
                  rx={1.5}
                  fill={
                    it.kind === 'frame'
                      ? 'rgba(161,161,170,0.14)'
                      : it.kind === 'sticky'
                        ? it.color || '#fef08a'
                        : it.kind === 'shape'
                          ? it.color || '#fafafa'
                          : '#a1a1aa'
                  }
                  stroke={it.kind === 'frame' ? 'rgba(212,212,216,0.5)' : 'none'}
                  strokeWidth={0.75}
                />
              ))}
              {board.strokes.map((s) => (
                <path
                  key={`mms-${s.id}`}
                  d={getStrokeSvgPath(
                    s.points.map((p) => ({
                      x: (p.x - minimapData.minX) * minimapData.scale + minimapData.offsetX,
                      y: (p.y - minimapData.minY) * minimapData.scale + minimapData.offsetY,
                    }))
                  )}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={1}
                  strokeOpacity={0.7}
                />
              ))}
              <rect
                x={(minimapData.viewMinX - minimapData.minX) * minimapData.scale + minimapData.offsetX}
                y={(minimapData.viewMinY - minimapData.minY) * minimapData.scale + minimapData.offsetY}
                width={Math.max(8, minimapData.viewW * minimapData.scale)}
                height={Math.max(6, minimapData.viewH * minimapData.scale)}
                fill="rgba(255,255,255,0.06)"
                stroke="#fafafa"
                strokeWidth={1}
              />
            </svg>
          )}
        </div>

        {/* Helpful subtle canvas hint when empty */}
        {board.items.length === 0 && board.strokes.length === 0 && board.arrows.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-center text-xs text-[var(--text-muted)] shadow-lg">
              Double-click anywhere to add a sticky note · Drag notes from Explorer ·{' '}
              <span className="font-mono">L</span> Laser · <span className="font-mono">Shift+1</span> Fit all
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
