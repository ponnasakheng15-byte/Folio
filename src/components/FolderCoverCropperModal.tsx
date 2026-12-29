import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, X, ZoomIn, Crop, Check } from 'lucide-react';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { extractDominantColorFromImageSrc, pickDominantColorFromPixels } from '../utils/colorExtract';
import {
  CROP_VIEWPORT_HEIGHT,
  CROP_VIEWPORT_WIDTH,
  EXPORT_HEIGHT,
  EXPORT_WIDTH,
  MAX_ZOOM,
  MIN_ZOOM,
  clampCropOffset,
  computeCropTransform,
  computeExportDrawRect,
} from '../utils/folderCoverCrop';

interface FolderCoverCropperModalProps {
  open: boolean;
  imageSrc: string;
  fileName: string;
  mimeType: string;
  onCancel: () => void;
  onApply: (dataUrl: string, dominantColor: string) => void;
}

export const FolderCoverCropperModal: React.FC<FolderCoverCropperModalProps> = ({
  open,
  imageSrc,
  fileName,
  mimeType,
  onCancel,
  onApply,
}) => {
  const { rendered, phase } = useAnimatedPresence(open, 155);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setProcessing(false);
  }, [open, imageSrc]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!rendered || !imageSrc) return null;
  const exiting = phase === 'closing';

  // Base scale fills the entire 1.55:1 landscape viewport edge-to-edge at 1.0x zoom (no blank bars)
  const { displayW, displayH, maxOffsetX, maxOffsetY } = computeCropTransform(
    naturalSize.w,
    naturalSize.h,
    zoom
  );

  const clampOffset = (x: number, y: number, z = zoom) => {
    const next = computeCropTransform(naturalSize.w, naturalSize.h, z);
    return clampCropOffset(x, y, next.maxOffsetX, next.maxOffsetY);
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    setZoom(clampedZ);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZ));
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offset.x,
      origOffsetY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setOffset(
      clampOffset(
        dragStateRef.current.origOffsetX + dx,
        dragStateRef.current.origOffsetY + dy
      )
    );
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const handleApplyCrop = async () => {
    const img = imgRef.current;
    if (!img || processing) return;
    setProcessing(true);

    try {
      const canvas = document.createElement('canvas');
      canvas.width = EXPORT_WIDTH;
      canvas.height = EXPORT_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const dominant = await extractDominantColorFromImageSrc(imageSrc);
        onApply(imageSrc, dominant);
        return;
      }

      // Match the dark crop stage background so letterboxed framing matches preview 1:1
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

      // Convert viewport crop coordinates back to output landscape canvas pixels
      const { drawX, drawY, drawW, drawH } = computeExportDrawRect(
        naturalSize.w,
        naturalSize.h,
        zoom,
        offset.x,
        offset.y
      );

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      // Sample dominant color from the visible image area (ignoring any stage backdrop bars)
      let dominant = '#52525b';
      try {
        const sx = Math.max(0, drawX);
        const sy = Math.max(0, drawY);
        const sw = Math.min(EXPORT_WIDTH, drawX + drawW) - sx;
        const sh = Math.min(EXPORT_HEIGHT, drawY + drawH) - sy;
        const sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 64;
        sampleCanvas.height = 42;
        const sctx = sampleCanvas.getContext('2d');
        if (sctx && sw > 1 && sh > 1) {
          sctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, 64, 42);
          dominant = pickDominantColorFromPixels(sctx.getImageData(0, 0, 64, 42).data);
        } else {
          dominant = await extractDominantColorFromImageSrc(imageSrc);
        }
      } catch {
        dominant = await extractDominantColorFromImageSrc(imageSrc);
      }

      const outType = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      const dataUrl = outType === 'image/jpeg'
        ? canvas.toDataURL('image/jpeg', 0.9)
        : canvas.toDataURL('image/png');
      onApply(dataUrl, dominant);
    } finally {
      setProcessing(false);
    }
  };

  const handleUseFull = async () => {
    if (processing) return;
    setProcessing(true);
    try {
      const dominant = await extractDominantColorFromImageSrc(imageSrc);
      onApply(imageSrc, dominant);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/75 ${
        exiting ? 'animate-backdrop-exit' : 'animate-backdrop'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Crop folder cover image"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className={`w-full max-w-[440px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden ${
          exiting ? 'animate-modal-exit' : 'animate-modal'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <Crop className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[13px] font-semibold text-[var(--text-heading)] leading-tight">
                Crop Folder Cover
              </h2>
              <p className="text-[11px] text-[var(--text-faint)] truncate">{fileName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            aria-label="Cancel crop"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Locked 1.55:1 Landscape Crop Stage */}
        <div className="px-5 pt-5 pb-4 flex flex-col items-center gap-4">
          <div
            className={`relative rounded-lg overflow-hidden border border-[var(--border-strong)] bg-[#09090b] select-none touch-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{ width: CROP_VIEWPORT_WIDTH, height: CROP_VIEWPORT_HEIGHT }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Cover crop preview"
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                setNaturalSize({
                  w: target.naturalWidth || 1,
                  h: target.naturalHeight || 1,
                });
              }}
              className="absolute top-1/2 left-1/2 max-w-none pointer-events-none select-none"
              style={{
                width: `${displayW}px`,
                height: `${displayH}px`,
                transform: `translate(-50%, -50%) translate(${Math.max(
                  -maxOffsetX,
                  Math.min(maxOffsetX, offset.x)
                )}px, ${Math.max(-maxOffsetY, Math.min(maxOffsetY, offset.y))}px)`,
              }}
            />
            {/* Crisp rule-of-thirds crop guide overlay */}
            <div className="absolute inset-0 pointer-events-none">
              <div className="w-full h-full border border-white/25 rounded-lg" />
              <div className="absolute top-1/3 inset-x-0 h-px bg-white/15" />
              <div className="absolute top-2/3 inset-x-0 h-px bg-white/15" />
              <div className="absolute left-1/3 inset-y-0 w-px bg-white/15" />
              <div className="absolute left-2/3 inset-y-0 w-px bg-white/15" />
            </div>
          </div>

          <p className="text-center text-[11px] text-[var(--text-faint)]">
            Drag to pan · Matches folder cover ratio
          </p>

          {/* Zoom Slider & Reset */}
          <div className="w-full flex items-center gap-3">
            <ZoomIn className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              aria-label="Zoom cover image"
              className="folio-slider flex-1"
            />
            <span className="text-[11px] tabular-nums text-[var(--text-muted)] w-10 text-right">
              {zoom.toFixed(1)}×
            </span>
            <button
              type="button"
              onClick={handleReset}
              title="Reset zoom and position"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={handleUseFull}
            disabled={processing}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] disabled:opacity-50 transition-colors cursor-pointer"
          >
            Skip Crop / Use Full
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={processing}
              className="px-3 py-1.5 rounded-lg text-[12px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyCrop}
              disabled={processing}
              className="motion-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-[12px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {processing ? 'Applying...' : 'Apply Cover'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
