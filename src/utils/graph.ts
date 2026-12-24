import type { GraphData, GraphEdge, GraphNode, GraphScope, Note } from '../types/vault';
import { extractTags, extractWikiLinks } from './markdown';
import { normalizeTitle } from './vault';

export function buildGraphData(
  notes: Note[],
  scope: GraphScope = 'global',
  focusNoteId: string | null = null,
  includeUnresolved = true
): GraphData {
  const noteByKey = new Map<string, Note>();
  const nodeMap = new Map<string, GraphNode>();

  for (const note of notes) {
    noteByKey.set(normalizeTitle(note.title), note);
    nodeMap.set(note.id, {
      id: note.id,
      noteId: note.id,
      title: note.title,
      exists: true,
      degree: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 8,
      tags: extractTags(note.content),
      folderId: note.folderId,
    });
  }

  const edgeSet = new Set<string>();
  const edges: GraphEdge[] = [];

  for (const note of notes) {
    const links = extractWikiLinks(note.content);
    for (const link of links) {
      const targetKey = normalizeTitle(link.target);
      if (!targetKey) continue;

      const resolved = noteByKey.get(targetKey);
      let targetId: string;
      let exists = true;

      if (resolved) {
        if (resolved.id === note.id) continue;
        targetId = resolved.id;
      } else {
        if (!includeUnresolved) continue;
        targetId = `ghost:${targetKey}`;
        exists = false;
        if (!nodeMap.has(targetId)) {
          nodeMap.set(targetId, {
            id: targetId,
            noteId: null,
            title: link.target,
            exists: false,
            degree: 0,
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            radius: 6,
            tags: [],
            folderId: null,
          });
        }
      }

      const edgeKey = [note.id, targetId].sort().join('->');
      if (edgeSet.has(edgeKey)) continue;
      edgeSet.add(edgeKey);
      edges.push({
        id: edgeKey,
        source: note.id,
        target: targetId,
        exists,
      });
    }
  }

  // Degree calculation
  for (const edge of edges) {
    const s = nodeMap.get(edge.source);
    const t = nodeMap.get(edge.target);
    if (s) s.degree += 1;
    if (t) t.degree += 1;
  }

  let nodes = Array.from(nodeMap.values());
  let filteredEdges = edges;

  if (scope === 'local' && focusNoteId && nodeMap.has(focusNoteId)) {
    const visibleIds = new Set<string>([focusNoteId]);
    for (const edge of edges) {
      if (edge.source === focusNoteId) visibleIds.add(edge.target);
      if (edge.target === focusNoteId) visibleIds.add(edge.source);
    }
    nodes = nodes.filter((n) => visibleIds.has(n.id));
    filteredEdges = edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
  }

  // Assign deterministic golden-angle initial positions so graphs look balanced immediately
  const total = Math.max(nodes.length, 1);
  nodes.forEach((node, idx) => {
    const angle = idx * 2.399963229728653; // golden angle
    const dist = Math.sqrt(idx + 0.5) * Math.max(48, Math.min(95, 360 / Math.sqrt(total + 1)));
    node.x = Math.cos(angle) * dist;
    node.y = Math.sin(angle) * dist;
    node.radius = node.exists ? Math.min(18, 7 + node.degree * 2.2) : 5.5;
  });

  return { nodes, edges: filteredEdges };
}

export function stepForceLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  pinnedNodeId: string | null = null,
  alpha = 1
): void {
  const repulsion = 11500;
  const springLength = 195;
  const springStrength = 0.042;
  const centerGravity = 0.012;
  const damping = 0.82;

  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  // Repulsive force between pairs
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const distSq = dx * dx + dy * dy + 0.01;
      const dist = Math.sqrt(distSq);
      const force = (repulsion * alpha) / distSq;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      if (a.id !== pinnedNodeId) {
        a.vx -= fx;
        a.vy -= fy;
      }
      if (b.id !== pinnedNodeId) {
        b.vx += fx;
        b.vy += fy;
      }
    }
  }

  // Spring attraction along edges
  for (const edge of edges) {
    const a = nodeById.get(edge.source);
    const b = nodeById.get(edge.target);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
    const diff = (dist - springLength) * springStrength * alpha;
    const fx = (dx / dist) * diff;
    const fy = (dy / dist) * diff;
    if (a.id !== pinnedNodeId) {
      a.vx += fx;
      a.vy += fy;
    }
    if (b.id !== pinnedNodeId) {
      b.vx -= fx;
      b.vy -= fy;
    }
  }

  // Center gravity and velocity integration
  for (const node of nodes) {
    if (node.id === pinnedNodeId) {
      node.vx = 0;
      node.vy = 0;
      continue;
    }
    node.vx -= node.x * centerGravity * alpha;
    node.vy -= node.y * centerGravity * alpha;
    node.vx *= damping;
    node.vy *= damping;

    // Clamp velocity to avoid explosion
    const speed = Math.sqrt(node.vx * node.vx + node.vy * node.vy);
    if (speed > 24) {
      node.vx = (node.vx / speed) * 24;
      node.vy = (node.vy / speed) * 24;
    }
    node.x += node.vx;
    node.y += node.vy;
  }
}
