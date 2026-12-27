import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Search, X } from 'lucide-react';
import type { GraphEdge, GraphNode, GraphScope, Note } from '../types/vault';
import { buildGraphData, stepForceLayout } from '../utils/graph';

interface GraphViewProps {
  notes: Note[];
  activeNoteId: string | null;
  themeKey: string;
  onOpenNoteById: (noteId: string) => void;
  onOpenWikiLink: (title: string) => void;
  onClose: () => void;
}

interface GraphPalette {
  grid: string;
  edge: string;
  edgeDim: string;
  node: string;
  nodeDim: string;
  text: string;
  textDim: string;
  accent: string;
  accentText: string;
  heading: string;
}

function readGraphPalette(): GraphPalette {
  const styles = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    grid: get('--graph-grid', 'rgba(255, 255, 255, 0.04)'),
    edge: get('--graph-edge', 'rgba(148, 150, 162, 0.35)'),
    edgeDim: get('--graph-edge-dim', 'rgba(90, 92, 102, 0.16)'),
    node: get('--graph-node', '#c5c7d0'),
    nodeDim: get('--graph-node-dim', 'rgba(140, 142, 154, 0.24)'),
    text: get('--graph-text', '#c0c2cb'),
    textDim: get('--graph-text-dim', 'rgba(160, 162, 172, 0.2)'),
    accent: get('--accent', '#fafafa'),
    accentText: get('--accent-text', '#e4e4e7'),
    heading: get('--text-heading', '#f5f3ff'),
  };
}

export const GraphView = memo(function GraphView({
  notes,
  activeNoteId,
  themeKey,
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
  const paletteRef = useRef<GraphPalette>(readGraphPalette());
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

  useEffect(() => {
    // Re-read computed CSS vars whenever the active theme changes
    const raf = window.requestAnimationFrame(() => {
      paletteRef.current = readGraphPalette();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [themeKey]);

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
      const palette = paletteRef.current;

      if (alphaRef.current > 0.02 || dragRef.current.type === 'node') {
        const pinnedId = dragRef.current.type === 'node' ? dragRef.current.nodeId : null;
        stepForceLayout(nodes, edges, pinnedId, Math.max(alphaRef.current, 0.25));
        alphaRef.current *= 0.965;
      }

      ctx.clearRect(0, 0, width, height);

      // Subtle architectural dot grid background
      const gridSpacing = 32 * cam.zoom;
      if (gridSpacing >= 14) {
        const offsetX =
          (((width / 2 + cam.x * cam.zoom) % gridSpacing) + gridSpacing) % gridSpacing;
        const offsetY =
          (((height / 2 + cam.y * cam.zoom) % gridSpacing) + gridSpacing) % gridSpacing;
        ctx.fillStyle = palette.grid;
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

      for (const edge of edges) {
        const a = nodeById.get(edge.source);
        const b = nodeById.get(edge.target);
        if (!a || !b) continue;

        const isHighlighted =
          hoveredId && (edge.source === hoveredId || edge.target === hoveredId);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);

        if (isHighlighted) {
          ctx.strokeStyle = palette.accentText;
          ctx.lineWidth = 1.8 / cam.zoom;
        } else if (hoveredId) {
          ctx.strokeStyle = palette.edgeDim;
          ctx.lineWidth = 1 / cam.zoom;
        } else {
          ctx.strokeStyle = edge.exists ? palette.edge : palette.accentText;
          ctx.globalAlpha = edge.exists ? 1 : 0.45;
          ctx.lineWidth = 1.15 / cam.zoom;
        }

        if (!edge.exists) {
          ctx.setLineDash([4 / cam.zoom, 4 / cam.zoom]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.setLineDash([]);

      for (const node of nodes) {
        const isCurrent = node.noteId === activeNoteIdRef.current;
        const isHovered = node.id === hoveredId;
        const matchesQuery = q && node.title.toLowerCase().includes(q);
        const isDimmed = (hoveredId && !neighbors.has(node.id)) || (q && !matchesQuery);

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);

        if (isHovered || matchesQuery) {
          ctx.fillStyle = palette.accentText;
        } else if (isCurrent) {
          ctx.fillStyle = palette.accent;
        } else if (!node.exists) {
          ctx.fillStyle = isDimmed ? palette.nodeDim : palette.accentText;
          ctx.globalAlpha = isDimmed ? 0.5 : 0.55;
        } else {
          ctx.fillStyle = isDimmed ? palette.nodeDim : palette.node;
        }
        ctx.fill();
        ctx.globalAlpha = 1;

        if (isCurrent || isHovered) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 3.5 / cam.zoom, 0, Math.PI * 2);
          ctx.strokeStyle = isHovered ? palette.accentText : palette.accent;
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = 1.5 / cam.zoom;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        const fontSize = Math.max(10, Math.min(13, 12 / Math.sqrt(cam.zoom)));
        ctx.font = `${isCurrent || isHovered ? '600' : '400'} ${fontSize}px "DM Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isDimmed
          ? palette.textDim
          : isHovered || isCurrent || matchesQuery
            ? palette.heading
            : palette.text;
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
    const zoom = Math.max(
      0.45,
      Math.min(1.6, Math.min(rect.width / spanX, rect.height / spanY) * 0.78)
    );
    cameraRef.current = {
      x: -(minX + maxX) / 2,
      y: -(minY + maxY) / 2,
      zoom,
    };
  };

  return (
    <section
      aria-label="Interactive graph view"
      className="animate-pane @container relative flex h-full w-full min-w-0 flex-col bg-[var(--graph-bg)] transition-colors duration-180"
    >
      {/* Top Graph Toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="truncate text-sm font-semibold text-[var(--text-heading)] whitespace-nowrap">Graph View</h2>
          <span className="hidden whitespace-nowrap font-mono text-[11px] text-[var(--text-muted)] tabular-nums @xl:inline">
            {stats.nodes} nodes · {stats.edges} links
          </span>
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <div className="relative hidden @lg:block">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-faint)]"
            />
            <input
              type="search"
              value={highlightQuery}
              onChange={(e) => setHighlightQuery(e.target.value)}
              placeholder="Highlight note..."
              aria-label="Highlight note in graph"
              className="w-40 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] py-1 pr-2.5 pl-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Graph scope"
            className="flex shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setScope('global')}
              aria-pressed={scope === 'global'}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                scope === 'global'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              Global
            </button>
            <button
              type="button"
              onClick={() => setScope('local')}
              aria-pressed={scope === 'local'}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                scope === 'local'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              Local
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowUnresolved((prev) => !prev)}
            aria-pressed={showUnresolved}
            className={`hidden rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 @md:inline-flex ${
              showUnresolved
                ? 'border-[var(--accent)]/50 bg-[var(--bg-active)] text-[var(--accent-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-heading)]'
            }`}
          >
            Unresolved
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close graph view"
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden @sm:inline">Done</span>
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
        <div className="absolute right-4 bottom-4 flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1">
          <button
            type="button"
            onClick={() => {
              cameraRef.current.zoom = Math.max(0.35, cameraRef.current.zoom * 0.85);
            }}
            aria-label="Zoom out"
            className="rounded p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToView}
            aria-label="Fit graph to view"
            title="Fit to view"
            className="rounded p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraRef.current.zoom = Math.min(2.8, cameraRef.current.zoom * 1.18);
            }}
            aria-label="Zoom in"
            className="rounded p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-4 left-4 text-xs text-[var(--text-muted)]">
          {hoveredTitle ? (
            <span className="text-[var(--accent-text)]">
              Click to open &ldquo;{hoveredTitle}&rdquo;
            </span>
          ) : (
            <span>Click a node to open · Drag to rearrange · Scroll to zoom</span>
          )}
        </div>
      </div>
    </section>
  );
});
