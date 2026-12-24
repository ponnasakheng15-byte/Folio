import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { GraphEdge, GraphNode, GraphScope, Note } from '../types/vault';
import { buildGraphData, stepForceLayout } from '../utils/graph';

interface GraphViewProps {
  notes: Note[];
  activeNoteId: string | null;
  onOpenNoteById: (noteId: string) => void;
  onOpenWikiLink: (title: string) => void;
  onClose: () => void;
}

export function GraphView({
  notes,
  activeNoteId,
  onOpenNoteById,
  onOpenWikiLink,
  onClose,
}: GraphViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [scope, setScope] = useState<GraphScope>('global');
  const [showUnresolved, setShowUnresolved] = useState(true);
  const [highlightQuery, setHighlightQuery] = useState('');
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);

  const graphNodesRef = useRef<GraphNode[]>([]);
  const graphEdgesRef = useRef<GraphEdge[]>([]);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<{
    type: 'none' | 'node' | 'pan';
    nodeId: string | null;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    type: 'none',
    nodeId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });
  const hoveredIdRef = useRef<string | null>(null);
  const alphaRef = useRef(1);
  const activeNoteIdRef = useRef(activeNoteId);
  const highlightQueryRef = useRef(highlightQuery);

  activeNoteIdRef.current = activeNoteId;
  highlightQueryRef.current = highlightQuery;

  const stats = useMemo(() => {
    const data = buildGraphData(notes, scope, activeNoteId, showUnresolved);
    return {
      nodes: data.nodes.length,
      edges: data.edges.length,
    };
  }, [notes, scope, activeNoteId, showUnresolved]);

  useEffect(() => {
    const data = buildGraphData(notes, scope, activeNoteId, showUnresolved);
    graphNodesRef.current = data.nodes;
    graphEdgesRef.current = data.edges;
    cameraRef.current = { x: 0, y: 0, zoom: 1 };
    alphaRef.current = 1;

    // Pre-warm layout so nodes appear cleanly settled on first paint
    for (let i = 0; i < 65; i++) {
      stepForceLayout(graphNodesRef.current, graphEdgesRef.current, null, 1 - i / 90);
    }
  }, [notes, scope, activeNoteId, showUnresolved]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const draw = () => {
      const nodes = graphNodesRef.current;
      const edges = graphEdgesRef.current;
      const cam = cameraRef.current;

      if (alphaRef.current > 0.02 || dragRef.current.type === 'node') {
        const pinnedId = dragRef.current.type === 'node' ? dragRef.current.nodeId : null;
        stepForceLayout(nodes, edges, pinnedId, Math.max(alphaRef.current, 0.25));
        alphaRef.current *= 0.965;
      }

      ctx.clearRect(0, 0, width, height);

      // Subtle architectural dot grid background
      const gridSpacing = 32 * cam.zoom;
      if (gridSpacing >= 14) {
        const offsetX = ((width / 2 + cam.x * cam.zoom) % gridSpacing + gridSpacing) % gridSpacing;
        const offsetY = ((height / 2 + cam.y * cam.zoom) % gridSpacing + gridSpacing) % gridSpacing;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        for (let gx = offsetX; gx < width; gx += gridSpacing) {
          for (let gy = offsetY; gy < height; gy += gridSpacing) {
            ctx.fillRect(gx, gy, 1.25, 1.25);
          }
        }
      }

      ctx.save();
      ctx.translate(width / 2 + cam.x * cam.zoom, height / 2 + cam.y * cam.zoom);
      ctx.scale(cam.zoom, cam.zoom);

      const hoveredId = hoveredIdRef.current;
      const q = highlightQueryRef.current.trim().toLowerCase();
      const nodeById = new Map(nodes.map((n) => [n.id, n]));

      const neighbors = new Set<string>();
      if (hoveredId) {
        neighbors.add(hoveredId);
        for (const edge of edges) {
          if (edge.source === hoveredId) neighbors.add(edge.target);
          if (edge.target === hoveredId) neighbors.add(edge.source);
        }
      }

      // Draw edges
      for (const edge of edges) {
        const a = nodeById.get(edge.source);
        const b = nodeById.get(edge.target);
        if (!a || !b) continue;

        const isHighlighted = hoveredId && (edge.source === hoveredId || edge.target === hoveredId);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);

        if (isHighlighted) {
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.9)';
          ctx.lineWidth = 1.8 / cam.zoom;
        } else if (hoveredId) {
          ctx.strokeStyle = 'rgba(90, 92, 102, 0.16)';
          ctx.lineWidth = 1 / cam.zoom;
        } else {
          ctx.strokeStyle = edge.exists ? 'rgba(148, 150, 162, 0.35)' : 'rgba(124, 58, 237, 0.28)';
          ctx.lineWidth = 1.15 / cam.zoom;
        }

        if (!edge.exists) {
          ctx.setLineDash([4 / cam.zoom, 4 / cam.zoom]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Draw nodes and labels
      for (const node of nodes) {
        const isCurrent = node.noteId === activeNoteIdRef.current;
        const isHovered = node.id === hoveredId;
        const matchesQuery = q && node.title.toLowerCase().includes(q);
        const isDimmed =
          (hoveredId && !neighbors.has(node.id)) ||
          (q && !matchesQuery);

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);

        if (isHovered || matchesQuery) {
          ctx.fillStyle = '#a78bfa';
        } else if (isCurrent) {
          ctx.fillStyle = '#7c3aed';
        } else if (!node.exists) {
          ctx.fillStyle = isDimmed ? 'rgba(110, 96, 158, 0.2)' : '#524973';
        } else {
          ctx.fillStyle = isDimmed ? 'rgba(140, 142, 154, 0.25)' : '#c5c7d0';
        }
        ctx.fill();

        if (isCurrent || isHovered) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 3.5 / cam.zoom, 0, Math.PI * 2);
          ctx.strokeStyle = isHovered ? 'rgba(196, 181, 253, 0.85)' : 'rgba(124, 58, 237, 0.7)';
          ctx.lineWidth = 1.5 / cam.zoom;
          ctx.stroke();
        }

        // Labels
        const fontSize = Math.max(10, Math.min(13, 12 / Math.sqrt(cam.zoom)));
        ctx.font = `${isCurrent || isHovered ? '600' : '400'} ${fontSize}px "DM Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isDimmed
          ? 'rgba(160, 162, 172, 0.2)'
          : isHovered || isCurrent || matchesQuery
            ? '#f5f3ff'
            : '#c0c2cb';
        ctx.fillText(node.title, node.x, node.y + node.radius + 6);
      }

      ctx.restore();
      animId = window.requestAnimationFrame(draw);
    };

    animId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  const toWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2) / cam.zoom - cam.x,
      y: (clientY - rect.top - rect.height / 2) / cam.zoom - cam.y,
    };
  };

  const findNodeAt = (wx: number, wy: number): GraphNode | null => {
    const nodes = graphNodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const dx = wx - n.x;
      const dy = wy - n.y;
      const hitRadius = n.radius + 8 / cameraRef.current.zoom;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return n;
      }
    }
    return null;
  };

  const fitToView = () => {
    const nodes = graphNodesRef.current;
    const container = containerRef.current;
    if (!container || nodes.length === 0) {
      cameraRef.current = { x: 0, y: 0, zoom: 1 };
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x - 40);
      maxX = Math.max(maxX, n.x + 40);
      minY = Math.min(minY, n.y - 40);
      maxY = Math.max(maxY, n.y + 40);
    }
    const rect = container.getBoundingClientRect();
    const spanX = Math.max(120, maxX - minX);
    const spanY = Math.max(120, maxY - minY);
    const zoom = Math.max(0.45, Math.min(1.6, Math.min(rect.width / spanX, rect.height / spanY) * 0.78));
    cameraRef.current = {
      x: -(minX + maxX) / 2,
      y: -(minY + maxY) / 2,
      zoom,
    };
  };

  return (
    <section
      aria-label="Interactive graph view"
      className="relative flex h-full w-full flex-col bg-[#161618]"
    >
      {/* Top Graph Toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#2d2d2d] bg-[#1b1b1e] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="truncate text-sm font-semibold text-[#f1f2f5]">Graph View</h2>
          <span className="hidden font-mono text-[11px] text-[#7f828d] tabular-nums sm:inline">
            {stats.nodes} nodes · {stats.edges} links
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative hidden md:block">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[#777a84]"
            />
            <input
              type="search"
              value={highlightQuery}
              onChange={(e) => setHighlightQuery(e.target.value)}
              placeholder="Highlight note..."
              aria-label="Highlight note in graph"
              className="w-40 rounded-md border border-[#2d2d2d] bg-[#141416] py-1 pr-2.5 pl-7 text-xs text-[#e5e7eb] placeholder:text-[#6f727d] focus:border-[#7c3aed] focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Graph scope"
            className="flex items-center rounded-md border border-[#2d2d2d] bg-[#141416] p-0.5"
          >
            <button
              type="button"
              onClick={() => setScope('global')}
              aria-pressed={scope === 'global'}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'global'
                  ? 'bg-[#2a2736] text-[#f3f2f8]'
                  : 'text-[#8f9299] hover:text-[#dcddde]'
              }`}
            >
              Global
            </button>
            <button
              type="button"
              onClick={() => setScope('local')}
              aria-pressed={scope === 'local'}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'local'
                  ? 'bg-[#2a2736] text-[#f3f2f8]'
                  : 'text-[#8f9299] hover:text-[#dcddde]'
              }`}
            >
              Local
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowUnresolved((prev) => !prev)}
            aria-pressed={showUnresolved}
            className={`hidden rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:inline-flex ${
              showUnresolved
                ? 'border-[#3e3852] bg-[#242030] text-[#c4b5fd]'
                : 'border-[#2d2d2d] bg-[#202024] text-[#8f9299] hover:text-[#dcddde]'
            }`}
          >
            Unresolved
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close graph view"
            className="inline-flex items-center gap-1 rounded-md border border-[#2d2d2d] bg-[#222226] px-2.5 py-1 text-xs font-medium text-[#dcddde] transition-colors hover:bg-[#2c2c33] whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            <span>Done</span>
          </button>
        </div>
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="graph-canvas"
          onPointerDown={(e) => {
            const world = toWorld(e.clientX, e.clientY);
            const hit = findNodeAt(world.x, world.y);
            e.currentTarget.setPointerCapture(e.pointerId);
            if (hit) {
              dragRef.current = {
                type: 'node',
                nodeId: hit.id,
                startX: e.clientX,
                startY: e.clientY,
                lastX: e.clientX,
                lastY: e.clientY,
                moved: false,
              };
            } else {
              dragRef.current = {
                type: 'pan',
                nodeId: null,
                startX: e.clientX,
                startY: e.clientY,
                lastX: e.clientX,
                lastY: e.clientY,
                moved: false,
              };
            }
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current;
            if (drag.type === 'node' && drag.nodeId) {
              const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
              if (dist > 4) drag.moved = true;
              const world = toWorld(e.clientX, e.clientY);
              const node = graphNodesRef.current.find((n) => n.id === drag.nodeId);
              if (node) {
                node.x = world.x;
                node.y = world.y;
                alphaRef.current = Math.max(alphaRef.current, 0.35);
              }
              return;
            }
            if (drag.type === 'pan') {
              const dx = e.clientX - drag.lastX;
              const dy = e.clientY - drag.lastY;
              if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
                drag.moved = true;
              }
              cameraRef.current.x += dx / cameraRef.current.zoom;
              cameraRef.current.y += dy / cameraRef.current.zoom;
              drag.lastX = e.clientX;
              drag.lastY = e.clientY;
              return;
            }

            const world = toWorld(e.clientX, e.clientY);
            const hit = findNodeAt(world.x, world.y);
            hoveredIdRef.current = hit?.id ?? null;
            setHoveredTitle(hit ? hit.title : null);
            e.currentTarget.style.cursor = hit ? 'pointer' : 'grab';
          }}
          onPointerUp={(e) => {
            const drag = dragRef.current;
            if (drag.type === 'node' && drag.nodeId && !drag.moved) {
              const node = graphNodesRef.current.find((n) => n.id === drag.nodeId);
              if (node) {
                if (node.noteId) {
                  onOpenNoteById(node.noteId);
                } else {
                  onOpenWikiLink(node.title);
                }
                onClose();
              }
            }
            dragRef.current.type = 'none';
            dragRef.current.nodeId = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          onPointerLeave={() => {
            hoveredIdRef.current = null;
            setHoveredTitle(null);
          }}
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.12 : 0.9;
            cameraRef.current.zoom = Math.max(0.35, Math.min(2.8, cameraRef.current.zoom * factor));
          }}
          className="block h-full w-full touch-none"
        />

        {/* Quiet Zoom Controls */}
        <div className="absolute right-4 bottom-4 flex items-center gap-1 rounded-md border border-[#2d2d2d] bg-[#1e1e22]/95 p-1">
          <button
            type="button"
            onClick={() => {
              cameraRef.current.zoom = Math.max(0.35, cameraRef.current.zoom * 0.85);
            }}
            aria-label="Zoom out"
            className="rounded p-1.5 text-[#a1a3ab] hover:bg-[#2a2a30] hover:text-[#f3f4f6]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            aria-label="Fit graph to view"
            title="Fit to view"
            className="rounded p-1.5 text-[#a1a3ab] hover:bg-[#2a2a30] hover:text-[#f3f4f6]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraRef.current.zoom = Math.min(2.8, cameraRef.current.zoom * 1.18);
            }}
            aria-label="Zoom in"
            className="rounded p-1.5 text-[#a1a3ab] hover:bg-[#2a2a30] hover:text-[#f3f4f6]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Minimal legend / hover readout */}
        <div className="pointer-events-none absolute bottom-4 left-4 text-xs text-[#8f9299]">
          {hoveredTitle ? (
            <span className="text-[#ddd6fe]">Click to open &ldquo;{hoveredTitle}&rdquo;</span>
          ) : (
            <span>Click a node to open · Drag to rearrange · Scroll to zoom</span>
          )}
        </div>
      </div>
    </section>
  );
}
