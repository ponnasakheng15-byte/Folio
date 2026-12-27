import type { Board, BoardItem, BoardPoint, Note } from '../types/vault';

export const SNAP_GRID_SIZE = 20;
export const ALIGN_THRESHOLD = 6;

export interface AlignmentGuide {
  axis: 'x' | 'y';
  position: number;
  start: number;
  end: number;
}

export interface BoardBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export function snapValue(value: number, gridSize = SNAP_GRID_SIZE): number {
  if (!Number.isFinite(value) || gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

/**
 * Computes magnetic alignment guides when dragging an item near other items'
 * left/center/right or top/middle/bottom edges, returning snapped coordinates.
 */
export function computeAlignmentGuides(
  movingRect: { x: number; y: number; width: number; height: number },
  others: BoardItem[],
  threshold = ALIGN_THRESHOLD
): { x: number; y: number; guides: AlignmentGuide[] } {
  let snappedX = movingRect.x;
  let snappedY = movingRect.y;
  let bestDx = threshold + 1;
  let bestDy = threshold + 1;
  let bestGuideX: AlignmentGuide | null = null;
  let bestGuideY: AlignmentGuide | null = null;

  const mLeft = movingRect.x;
  const mCenterX = movingRect.x + movingRect.width / 2;
  const mRight = movingRect.x + movingRect.width;
  const mTop = movingRect.y;
  const mCenterY = movingRect.y + movingRect.height / 2;
  const mBottom = movingRect.y + movingRect.height;

  for (const other of others) {
    const oLeft = other.x;
    const oCenterX = other.x + other.width / 2;
    const oRight = other.x + other.width;
    const oTop = other.y;
    const oCenterY = other.y + other.height / 2;
    const oBottom = other.y + other.height;

    const xTargets: Array<{ target: number; moving: number; offset: number }> = [
      { target: oLeft, moving: mLeft, offset: 0 },
      { target: oRight, moving: mLeft, offset: 0 },
      { target: oCenterX, moving: mCenterX, offset: movingRect.width / 2 },
      { target: oLeft, moving: mRight, offset: movingRect.width },
      { target: oRight, moving: mRight, offset: movingRect.width },
    ];

    for (const c of xTargets) {
      const dist = Math.abs(c.target - c.moving);
      if (dist <= threshold && dist < bestDx) {
        bestDx = dist;
        snappedX = c.target - c.offset;
        bestGuideX = {
          axis: 'x',
          position: c.target,
          start: Math.min(mTop, oTop) - 24,
          end: Math.max(mBottom, oBottom) + 24,
        };
      }
    }

    const yTargets: Array<{ target: number; moving: number; offset: number }> = [
      { target: oTop, moving: mTop, offset: 0 },
      { target: oBottom, moving: mTop, offset: 0 },
      { target: oCenterY, moving: mCenterY, offset: movingRect.height / 2 },
      { target: oTop, moving: mBottom, offset: movingRect.height },
      { target: oBottom, moving: mBottom, offset: movingRect.height },
    ];

    for (const c of yTargets) {
      const dist = Math.abs(c.target - c.moving);
      if (dist <= threshold && dist < bestDy) {
        bestDy = dist;
        snappedY = c.target - c.offset;
        bestGuideY = {
          axis: 'y',
          position: c.target,
          start: Math.min(mLeft, oLeft) - 24,
          end: Math.max(mRight, oRight) + 24,
        };
      }
    }
  }

  const guides: AlignmentGuide[] = [];
  if (bestGuideX) guides.push(bestGuideX);
  if (bestGuideY) guides.push(bestGuideY);
  return { x: snappedX, y: snappedY, guides };
}

/**
 * Checks whether an item's center lies inside a frame rectangle.
 */
export function isItemInsideFrame(item: BoardItem, frame: BoardItem): boolean {
  if (item.id === frame.id || item.kind === 'frame') return false;
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  return (
    cx >= frame.x &&
    cx <= frame.x + frame.width &&
    cy >= frame.y &&
    cy <= frame.y + frame.height
  );
}

export function getItemsInFrame(items: BoardItem[], frame: BoardItem): BoardItem[] {
  return items.filter((item) => !item.locked && isItemInsideFrame(item, frame));
}

export function bringItemToFront(items: BoardItem[], itemId: string): BoardItem[] {
  const maxZ = items.reduce((m, i) => Math.max(m, i.zIndex ?? 0), 0);
  return items.map((item) => (item.id === itemId ? { ...item, zIndex: maxZ + 1 } : item));
}

export function sendItemToBack(items: BoardItem[], itemId: string): BoardItem[] {
  const minZ = items.reduce((m, i) => Math.min(m, i.zIndex ?? 0), 0);
  return items.map((item) => (item.id === itemId ? { ...item, zIndex: minZ - 1 } : item));
}

export function duplicateBoardItem(item: BoardItem, offset = 28): BoardItem {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...item,
    id: `${item.kind}-${suffix}`,
    x: item.x + offset,
    y: item.y + offset,
    locked: false,
    zIndex: (item.zIndex ?? 0) + 1,
    checklist: item.checklist
      ? item.checklist.map((entry, idx) => ({
          ...entry,
          id: `chk-${suffix}-${idx}`,
        }))
      : undefined,
  };
}

export function computeBoardBounds(board: Board): BoardBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const item of board.items) {
    include(item.x, item.y);
    include(item.x + item.width, item.y + item.height);
  }
  for (const stroke of board.strokes) {
    for (const p of stroke.points) include(p.x, p.y);
  }
  for (const arrow of board.arrows) {
    include(arrow.fromX, arrow.fromY);
    include(arrow.toX, arrow.toY);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function computeFitViewport(
  bounds: BoardBounds,
  viewWidth: number,
  viewHeight: number,
  padding = 64
): { x: number; y: number; zoom: number } {
  const safeW = Math.max(120, viewWidth - padding * 2);
  const safeH = Math.max(120, viewHeight - padding * 2);
  const rawZoom = Math.min(safeW / bounds.width, safeH / bounds.height);
  const zoom = Math.max(0.25, Math.min(2, Number(rawZoom.toFixed(3))));
  const cx = bounds.minX + bounds.width / 2;
  const cy = bounds.minY + bounds.height / 2;
  return {
    x: viewWidth / 2 - cx * zoom,
    y: viewHeight / 2 - cy * zoom,
    zoom,
  };
}

export function getStrokeSvgPath(points: BoardPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x + 0.1} ${p.y + 0.1}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${points[i].x} ${points[i].y}`;
  }
  return d;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveSvgBoardBg(background: Board['background']): { bg: string; isLight: boolean } {
  if (background === 'paper') return { bg: '#f3ecdc', isLight: true };
  if (background === 'blueprint') return { bg: '#172f6b', isLight: false };
  return { bg: '#09090b', isLight: false };
}

/**
 * Generates a self-contained SVG snapshot of the entire board (items, frames,
 * shapes, sticky notes, checklists, embedded vault notes, images, strokes, arrows).
 */
export function buildBoardSvgString(board: Board, notes: Note[] = [], padding = 48): string {
  const bounds = computeBoardBounds(board) ?? {
    minX: 0,
    minY: 0,
    maxX: 800,
    maxY: 600,
    width: 800,
    height: 600,
  };
  const vx = bounds.minX - padding;
  const vy = bounds.minY - padding;
  const vw = Math.ceil(bounds.width + padding * 2);
  const vh = Math.ceil(bounds.height + padding * 2);
  const { bg, isLight } = resolveSvgBoardBg(board.background);
  const defaultInk = isLight ? '#18181b' : '#f4f4f5';
  const sortedItems = [...board.items].sort((a, b) => {
    // Frames always sit underneath non-frame items at equal zIndex
    const aOrder = (a.kind === 'frame' ? -1000 : 0) + (a.zIndex ?? 0);
    const bOrder = (b.kind === 'frame' ? -1000 : 0) + (b.zIndex ?? 0);
    return aOrder - bOrder;
  });

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="${vx} ${vy} ${vw} ${vh}">`,
    `<defs><marker id="folio-export-arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto"><polygon points="0 0, 10 3.5, 0 7" fill="currentColor" /></marker></defs>`,
    `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${bg}" />`,
  ];

  for (const item of sortedItems) {
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    const transform = item.rotation ? ` transform="rotate(${item.rotation} ${cx} ${cy})"` : '';
    const stroke = item.color || (isLight ? '#27272a' : '#e4e4e7');
    const dash = item.borderStyle === 'dashed' ? ' stroke-dasharray="8 5"' : '';

    if (item.kind === 'frame') {
      parts.push(
        `<g${transform}>`,
        `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="10" fill="${stroke}" fill-opacity="0.06" stroke="${stroke}" stroke-opacity="0.45" stroke-width="1.5" stroke-dasharray="6 4" />`,
        `<text x="${item.x + 12}" y="${item.y + 20}" fill="${defaultInk}" font-family="Space Mono, monospace" font-size="12" font-weight="600">${escapeXml(item.label || item.text || 'Frame')}</text>`,
        `</g>`
      );
      continue;
    }

    if (item.kind === 'shape') {
      const fillOpacity = item.fillMode === 'solid' ? 0.92 : item.fillMode === 'outline' ? 0 : 0.16;
      const shapeColor = item.color || '#fafafa';
      const labelColor =
        item.fillMode === 'solid'
          ? shapeColor.toLowerCase() === '#fafafa' || shapeColor.toLowerCase() === '#f8fafc' || shapeColor.toLowerCase() === '#facc15'
            ? '#09090b'
            : '#ffffff'
          : defaultInk;
      parts.push(`<g${transform}>`);
      if (item.shapeKind === 'circle') {
        parts.push(
          `<ellipse cx="${cx}" cy="${cy}" rx="${item.width / 2}" ry="${item.height / 2}" fill="${shapeColor}" fill-opacity="${fillOpacity}" stroke="${shapeColor}" stroke-width="2"${dash} />`
        );
      } else if (item.shapeKind === 'diamond') {
        const pts = `${cx},${item.y} ${item.x + item.width},${cy} ${cx},${item.y + item.height} ${item.x},${cy}`;
        parts.push(
          `<polygon points="${pts}" fill="${shapeColor}" fill-opacity="${fillOpacity}" stroke="${shapeColor}" stroke-width="2"${dash} />`
        );
      } else {
        const rx = item.shapeKind === 'pill' ? Math.min(item.width, item.height) / 2 : 10;
        parts.push(
          `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="${rx}" fill="${shapeColor}" fill-opacity="${fillOpacity}" stroke="${shapeColor}" stroke-width="2"${dash} />`
        );
      }
      if (item.text) {
        parts.push(
          `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="${labelColor}" font-family="Space Mono, monospace" font-size="13" font-weight="500">${escapeXml(item.text)}</text>`
        );
      }
      parts.push(`</g>`);
      continue;
    }

    if (item.kind === 'image' && item.imageDataUrl) {
      parts.push(
        `<image${transform} href="${item.imageDataUrl}" x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" preserveAspectRatio="xMidYMid meet" />`
      );
      continue;
    }

    if (item.kind === 'sticky') {
      const fill = item.color || '#fef08a';
      const ink = item.textColor || '#1f2937';
      parts.push(
        `<g${transform}>`,
        `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="8" fill="${fill}" />`,
        `<text x="${item.x + 14}" y="${item.y + 28}" fill="${ink}" font-family="Space Mono, monospace" font-size="${item.fontSize ?? 13}">${escapeXml((item.text ?? '').split('\n')[0] || '')}</text>`,
        `</g>`
      );
      continue;
    }

    if (item.kind === 'checklist') {
      const entries = item.checklist ?? [];
      parts.push(
        `<g${transform}>`,
        `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="8" fill="#161618" stroke="#2e2e33" stroke-width="1" />`,
        `<text x="${item.x + 14}" y="${item.y + 24}" fill="#fafafa" font-family="Space Mono, monospace" font-size="12" font-weight="700">${escapeXml(item.label || 'Checklist')}</text>`
      );
      entries.slice(0, 8).forEach((entry, idx) => {
        const ey = item.y + 48 + idx * 20;
        const mark = entry.done ? '☑' : '☐';
        parts.push(
          `<text x="${item.x + 14}" y="${ey}" fill="${entry.done ? '#71717a' : '#e4e4e7'}" font-family="Space Mono, monospace" font-size="11">${mark} ${escapeXml(entry.text.slice(0, 32))}</text>`
        );
      });
      parts.push(`</g>`);
      continue;
    }

    if (item.kind === 'note') {
      const linked = notes.find((n) => n.id === item.noteId);
      const title = linked?.title || item.label || 'Note';
      const bodyFirst = (linked?.content || item.text || '').replace(/\s+/g, ' ').trim().slice(0, 46);
      parts.push(
        `<g${transform}>`,
        `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="8" fill="#161618" stroke="#2e2e33" stroke-width="1" />`,
        `<text x="${item.x + 14}" y="${item.y + 26}" fill="#fafafa" font-family="Space Mono, monospace" font-size="12" font-weight="700">${escapeXml(title)}</text>`,
        `<text x="${item.x + 14}" y="${item.y + 48}" fill="#a1a1aa" font-family="Space Mono, monospace" font-size="11">${escapeXml(bodyFirst)}</text>`,
        `</g>`
      );
      continue;
    }

    // Plain text item
    parts.push(
      `<text${transform} x="${item.x + 6}" y="${item.y + (item.fontSize ?? 16) + 4}" fill="${item.textColor || defaultInk}" font-family="Space Mono, monospace" font-size="${item.fontSize ?? 16}">${escapeXml(item.text || '')}</text>`
    );
  }

  for (const s of board.strokes) {
    parts.push(
      `<path d="${getStrokeSvgPath(s.points)}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${s.tool === 'highlighter' ? 0.35 : 0.95}" />`
    );
  }

  for (const a of board.arrows) {
    parts.push(
      `<line x1="${a.fromX}" y1="${a.fromY}" x2="${a.toX}" y2="${a.toY}" stroke="${a.color}" color="${a.color}" stroke-width="${a.width}" stroke-linecap="round" marker-end="url(#folio-export-arrow)" />`
    );
  }

  parts.push('</svg>');
  return parts.join('');
}
