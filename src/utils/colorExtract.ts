import { mixHex, normalizeHexColor, relativeLuminance } from './themes';

/**
 * Extracts a rich, visually representative dominant color swatch from an image
 * or pixel buffer, biasing away from pure blacks, whites, and dull grays.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / delta) % 6;
  } else if (max === gn) {
    h = (bn - rn) / delta + 2;
  } else {
    h = (rn - gn) / delta + 4;
  }
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const hex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Pure pixel-sampling dominant color picker (unit-testable without DOM).
 * Expects RGBA Uint8ClampedArray or number[].
 */
export function pickDominantColorFromPixels(
  data: ArrayLike<number>,
  fallback = '#52525b'
): string {
  interface Bucket {
    count: number;
    weight: number;
    rSum: number;
    gSum: number;
    bSum: number;
  }

  const buckets = new Map<string, Bucket>();
  const totalPixels = Math.floor(data.length / 4);
  if (totalPixels === 0) return fallback;

  // Sample evenly up to ~4000 pixels for fast, deterministic results
  const step = Math.max(1, Math.floor(totalPixels / 4000));

  for (let i = 0; i < totalPixels; i += step) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];

    if (a < 160) continue;

    const { s, l } = rgbToHsl(r, g, b);
    // Ignore near-black and near-white pixels
    if (l < 0.1 || l > 0.92) continue;

    // Quantize into 24-unit RGB buckets to cluster similar hues
    const qr = Math.round(r / 24) * 24;
    const qg = Math.round(g / 24) * 24;
    const qb = Math.round(b / 24) * 24;
    const key = `${qr},${qg},${qb}`;

    // Strongly reward richer saturation and mid-range lightness
    const isGray = s < 0.14;
    const lightnessScore = 1 - Math.abs(l - 0.52) * 1.4;
    const weight = isGray
      ? 0.08 * Math.max(0.2, lightnessScore)
      : (0.6 + s * 3.2) * Math.max(0.25, lightnessScore);

    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.weight += weight;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
    } else {
      buckets.set(key, { count: 1, weight, rSum: r, gSum: g, bSum: b });
    }
  }

  let best: Bucket | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.weight > best.weight) {
      best = bucket;
    }
  }

  if (!best || best.count === 0) {
    return fallback;
  }

  return rgbToHex(best.rSum / best.count, best.gSum / best.count, best.bSum / best.count);
}

/**
 * Loads an image data URL or URL onto an offscreen canvas and samples
 * its richest dominant color swatch. For animated GIFs, browsers decode
 * the first frame onto the canvas without modifying the original GIF bytes.
 */
export async function extractDominantColorFromImageSrc(
  src: string,
  fallback = '#52525b'
): Promise<string> {
  if (typeof document === 'undefined') return fallback;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const imageData = ctx.getImageData(0, 0, size, size);
        resolve(pickDominantColorFromPixels(imageData.data, fallback));
      } catch {
        resolve(fallback);
      }
    };
    img.onerror = () => resolve(fallback);
    img.src = src;
  });
}

export interface FolderSleeveColors {
  base: string;
  tabBack: string;
  flapTop: string;
  flapBottom: string;
  text: string;
  mutedText: string;
  isLightBase: boolean;
}

export function deriveFolderSleeveColors(hexInput: string | undefined): FolderSleeveColors {
  const base = normalizeHexColor(hexInput || '', '#52525b');
  const lum = relativeLuminance(base);
  const isLightBase = lum > 0.56;
  return {
    base,
    tabBack: mixHex(base, '#000000', isLightBase ? 0.18 : 0.30),
    flapTop: mixHex(base, '#ffffff', isLightBase ? 0.06 : 0.14),
    flapBottom: mixHex(base, '#000000', isLightBase ? 0.06 : 0.09),
    text: isLightBase ? '#09090b' : '#ffffff',
    mutedText: isLightBase ? 'rgba(9, 9, 11, 0.72)' : 'rgba(255, 255, 255, 0.78)',
    isLightBase,
  };
}
