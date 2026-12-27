/**
 * Pure geometry helpers for Obsidian-style 25% edge split drop zone detection
 * and safe pane ratio clamping (horizontal min 300px, vertical min 220px).
 */

export type SplitDropZone = 'left' | 'right' | 'top' | 'bottom' | 'center';
export type SplitDirection = 'horizontal' | 'vertical';

export const MIN_SPLIT_WIDTH_PX = 300;
export const MIN_SPLIT_HEIGHT_PX = 220;

/**
 * Given normalized coordinates relX, relY in [0..1] inside a pane rect,
 * returns which edge zone (outer 25%) the cursor occupies, picking the closest
 * edge when inside a corner overlap.
 */
export function detectSplitDropZone(relX: number, relY: number): SplitDropZone {
  if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return 'center';

  const threshold = 0.25;
  const distLeft = relX;
  const distRight = 1 - relX;
  const distTop = relY;
  const distBottom = 1 - relY;

  const candidates: Array<{ zone: SplitDropZone; dist: number }> = [];
  if (distLeft <= threshold) candidates.push({ zone: 'left', dist: distLeft });
  if (distRight <= threshold) candidates.push({ zone: 'right', dist: distRight });
  if (distTop <= threshold) candidates.push({ zone: 'top', dist: distTop });
  if (distBottom <= threshold) candidates.push({ zone: 'bottom', dist: distBottom });

  if (candidates.length === 0) return 'center';
  candidates.sort((a, b) => a.dist - b.dist);
  return candidates[0].zone;
}

export function clampSplitRatioForDirection(
  ratio: number,
  totalPx: number,
  direction: SplitDirection
): number {
  const minPx = direction === 'vertical' ? MIN_SPLIT_HEIGHT_PX : MIN_SPLIT_WIDTH_PX;
  if (!Number.isFinite(totalPx) || totalPx <= minPx * 2) return 0.5;
  const minRatio = minPx / totalPx;
  const maxRatio = 1 - minRatio;
  return Math.max(minRatio, Math.min(maxRatio, ratio));
}
