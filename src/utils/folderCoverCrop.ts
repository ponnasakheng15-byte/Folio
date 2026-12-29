/**
 * Pure geometry helpers for the landscape Folder Cover cropper.
 * Matches the Home page front folder flap proportions (~1.55:1 landscape).
 */
export const FOLDER_COVER_ASPECT = 1.55;
export const CROP_VIEWPORT_WIDTH = 341; // 341 / 220 === 1.55 exact
export const CROP_VIEWPORT_HEIGHT = 220;
export const EXPORT_WIDTH = 620; // 620 / 400 === 1.55 exact
export const EXPORT_HEIGHT = 400;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

export interface CropTransform {
  baseScale: number;
  displayW: number;
  displayH: number;
  maxOffsetX: number;
  maxOffsetY: number;
}

/**
 * Computes the base "cover" scale so the image fills the entire landscape
 * crop frame edge-to-edge at 1.0x zoom with zero blank letterbox borders.
 */
export function computeCropBaseScale(
  naturalWidth: number,
  naturalHeight: number,
  viewportWidth = CROP_VIEWPORT_WIDTH,
  viewportHeight = CROP_VIEWPORT_HEIGHT
): number {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  return Math.max(viewportWidth / safeW, viewportHeight / safeH);
}

export function computeCropTransform(
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
  viewportWidth = CROP_VIEWPORT_WIDTH,
  viewportHeight = CROP_VIEWPORT_HEIGHT
): CropTransform {
  const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  const baseScale = computeCropBaseScale(
    naturalWidth,
    naturalHeight,
    viewportWidth,
    viewportHeight
  );
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const displayW = safeW * baseScale * clampedZoom;
  const displayH = safeH * baseScale * clampedZoom;
  const rawOffsetX = (displayW - viewportWidth) / 2;
  const rawOffsetY = (displayH - viewportHeight) / 2;
  const maxOffsetX = rawOffsetX > 1e-6 ? rawOffsetX : 0;
  const maxOffsetY = rawOffsetY > 1e-6 ? rawOffsetY : 0;
  return { baseScale, displayW, displayH, maxOffsetX, maxOffsetY };
}

export function clampCropOffset(
  x: number,
  y: number,
  maxOffsetX: number,
  maxOffsetY: number
): { x: number; y: number } {
  return {
    x: Math.max(-maxOffsetX, Math.min(maxOffsetX, x)),
    y: Math.max(-maxOffsetY, Math.min(maxOffsetY, y)),
  };
}

/**
 * Maps the current preview transform and offset into output canvas draw coordinates.
 */
export function computeExportDrawRect(
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
  viewportWidth = CROP_VIEWPORT_WIDTH,
  viewportHeight = CROP_VIEWPORT_HEIGHT,
  exportWidth = EXPORT_WIDTH,
  exportHeight = EXPORT_HEIGHT
): { drawX: number; drawY: number; drawW: number; drawH: number } {
  const transform = computeCropTransform(
    naturalWidth,
    naturalHeight,
    zoom,
    viewportWidth,
    viewportHeight
  );
  const clamped = clampCropOffset(offsetX, offsetY, transform.maxOffsetX, transform.maxOffsetY);
  const scaleX = exportWidth / viewportWidth;
  const scaleY = exportHeight / viewportHeight;
  const drawW = transform.displayW * scaleX;
  const drawH = transform.displayH * scaleY;
  const drawX = (exportWidth - drawW) / 2 + clamped.x * scaleX;
  const drawY = (exportHeight - drawH) / 2 + clamped.y * scaleY;
  return { drawX, drawY, drawW, drawH };
}
