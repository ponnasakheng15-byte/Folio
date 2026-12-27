import type {
  BuiltInThemeId,
  CustomThemePalette,
  SavedCustomTheme,
  ThemePresetDefinition,
  ThemeTokens,
} from '../types/settings';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeHexColor(input: string, fallback: string): string {
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex, '#1e1e1e');
  const num = parseInt(normalized.slice(1), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const t = clamp(weightB, 0, 1);
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastTextFor(backgroundHex: string): string {
  return relativeLuminance(backgroundHex) > 0.45 ? '#111827' : '#ffffff';
}

/**
 * Derive a complete, harmonious set of UI, Markdown, and Graph View tokens
 * from just four user-chosen base colors.
 */
export function deriveThemeTokens(palette: CustomThemePalette): ThemeTokens {
  const background = normalizeHexColor(palette.background, '#09090b');
  const sidebar = normalizeHexColor(palette.sidebar, '#0a0a0c');
  const text = normalizeHexColor(palette.text, '#fafafa');
  const accent = normalizeHexColor(palette.accent, '#fafafa');

  const isDark = relativeLuminance(background) < 0.45;
  const shiftTarget = isDark ? '#ffffff' : '#000000';
  const contrastTarget = isDark ? '#000000' : '#ffffff';

  const accentFg = contrastTextFor(accent);
  const accentHover = isDark ? mixHex(accent, '#000000', 0.14) : mixHex(accent, '#000000', 0.12);
  const accentText = isDark
    ? relativeLuminance(accent) > 0.35
      ? accent
      : mixHex(accent, '#ffffff', 0.38)
    : relativeLuminance(accent) < 0.22
      ? accent
      : mixHex(accent, '#000000', 0.28);

  const bgSurface = mixHex(background, shiftTarget, isDark ? 0.05 : 0.035);
  const bgElevated = mixHex(background, shiftTarget, isDark ? 0.09 : 0.01);
  const bgHover = mixHex(sidebar, shiftTarget, isDark ? 0.07 : 0.05);
  const bgActive = mixHex(sidebar, accent, isDark ? 0.18 : 0.13);
  const borderSubtle = mixHex(background, shiftTarget, isDark ? 0.09 : 0.11);
  const borderStrong = mixHex(background, shiftTarget, isDark ? 0.16 : 0.18);

  return {
    isDark,
    bgCanvas: background,
    bgSidebar: sidebar,
    bgHeader: mixHex(background, sidebar, 0.5),
    bgSurface,
    bgElevated,
    bgHover,
    bgActive,
    bgInput: mixHex(sidebar, isDark ? '#000000' : '#ffffff', isDark ? 0.16 : 0.5),
    bgCode: mixHex(background, contrastTarget, isDark ? 0.18 : 0.045),
    bgBlockquote: mixHex(background, shiftTarget, isDark ? 0.04 : 0.03),
    borderSubtle,
    borderStrong,
    textPrimary: text,
    textSecondary: mixHex(text, background, 0.18),
    textMuted: mixHex(text, background, 0.38),
    textFaint: mixHex(text, background, 0.52),
    textHeading: isDark ? mixHex(text, '#ffffff', 0.45) : mixHex(text, '#000000', 0.35),
    accent,
    accentHover,
    accentFg,
    accentSoft: hexToRgba(accent, isDark ? 0.2 : 0.12),
    accentText,
    accentMuted: mixHex(accentText, background, 0.28),
    linkExternal: isDark ? '#93c5fd' : '#2563eb',
    danger: isDark ? '#ef4444' : '#dc2626',
    dangerHover: isDark ? '#dc2626' : '#b91c1c',
    dangerSoft: isDark ? 'rgba(239, 68, 68, 0.15)' : 'rgba(220, 38, 38, 0.1)',
    scrollbarThumb: mixHex(background, shiftTarget, isDark ? 0.16 : 0.22),
    scrollbarThumbHover: mixHex(background, shiftTarget, isDark ? 0.28 : 0.35),
    overlay: isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(15, 23, 42, 0.38)',
    graphBg: mixHex(sidebar, contrastTarget, isDark ? 0.08 : 0.015),
    graphGrid: hexToRgba(isDark ? '#ffffff' : '#000000', isDark ? 0.045 : 0.06),
    graphEdge: hexToRgba(text, isDark ? 0.3 : 0.26),
    graphEdgeDim: hexToRgba(text, 0.1),
    graphNode: mixHex(text, background, 0.12),
    graphNodeDim: hexToRgba(text, 0.18),
    graphText: mixHex(text, background, 0.08),
    graphTextDim: hexToRgba(text, 0.18),
  };
}

export const BUILT_IN_THEMES: ThemePresetDefinition[] = [
  {
    id: 'obsidian-dark',
    name: 'Obsidian Dark',
    description: 'Solid obsidian black & crisp monochrome',
    palette: {
      background: '#09090b',
      sidebar: '#0d0d0f',
      text: '#f4f4f5',
      accent: '#fafafa',
    },
    tokens: {
      isDark: true,
      bgCanvas: '#09090b',
      bgSidebar: '#0d0d0f',
      bgHeader: '#0d0d0f',
      bgSurface: '#161618',
      bgElevated: '#141416',
      bgHover: '#1c1c1f',
      bgActive: '#232327',
      bgInput: '#111113',
      bgCode: '#111113',
      bgBlockquote: '#141416',
      borderSubtle: '#242428',
      borderStrong: '#2e2e33',
      textPrimary: '#f4f4f5',
      textSecondary: '#d4d4d8',
      textMuted: '#a1a1aa',
      textFaint: '#71717a',
      textHeading: '#fafafa',
      accent: '#fafafa',
      accentHover: '#e4e4e7',
      accentFg: '#09090b',
      accentSoft: '#1f1f24',
      accentText: '#fafafa',
      accentMuted: '#a1a1aa',
      linkExternal: '#e4e4e7',
      danger: '#ef4444',
      dangerHover: '#dc2626',
      dangerSoft: 'rgba(239, 68, 68, 0.14)',
      scrollbarThumb: '#27272a',
      scrollbarThumbHover: '#3f3f46',
      overlay: 'rgba(0, 0, 0, 0.72)',
      graphBg: '#09090b',
      graphGrid: 'rgba(255, 255, 255, 0.035)',
      graphEdge: 'rgba(255, 255, 255, 0.18)',
      graphEdgeDim: 'rgba(255, 255, 255, 0.07)',
      graphNode: '#e4e4e7',
      graphNodeDim: 'rgba(255, 255, 255, 0.18)',
      graphText: '#e4e4e7',
      graphTextDim: 'rgba(255, 255, 255, 0.18)',
    },
  },
  {
    id: 'clean-light',
    name: 'Clean Light',
    description: 'Solid studio white & deep ink monochrome',
    palette: {
      background: '#ffffff',
      sidebar: '#f8f8fa',
      text: '#09090b',
      accent: '#09090b',
    },
    tokens: {
      isDark: false,
      bgCanvas: '#ffffff',
      bgSidebar: '#f8f8fa',
      bgHeader: '#f8f8fa',
      bgSurface: '#f1f1f4',
      bgElevated: '#ffffff',
      bgHover: '#eaeaee',
      bgActive: '#e4e4e7',
      bgInput: '#f4f4f6',
      bgCode: '#f4f4f6',
      bgBlockquote: '#f4f4f6',
      borderSubtle: '#e4e4e7',
      borderStrong: '#d4d4d8',
      textPrimary: '#09090b',
      textSecondary: '#27272a',
      textMuted: '#52525b',
      textFaint: '#71717a',
      textHeading: '#09090b',
      accent: '#09090b',
      accentHover: '#27272a',
      accentFg: '#fafafa',
      accentSoft: '#eaeaee',
      accentText: '#09090b',
      accentMuted: '#52525b',
      linkExternal: '#18181b',
      danger: '#dc2626',
      dangerHover: '#b91c1c',
      dangerSoft: 'rgba(220, 38, 38, 0.10)',
      scrollbarThumb: '#d4d4d8',
      scrollbarThumbHover: '#a1a1aa',
      overlay: 'rgba(0, 0, 0, 0.36)',
      graphBg: '#f8f8fa',
      graphGrid: 'rgba(0, 0, 0, 0.045)',
      graphEdge: 'rgba(0, 0, 0, 0.2)',
      graphEdgeDim: 'rgba(0, 0, 0, 0.08)',
      graphNode: '#18181b',
      graphNodeDim: 'rgba(0, 0, 0, 0.18)',
      graphText: '#18181b',
      graphTextDim: 'rgba(0, 0, 0, 0.2)',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    description: 'Cool arctic blues & frost accents',
    palette: {
      background: '#2e3440',
      sidebar: '#272c36',
      text: '#e5e9f0',
      accent: '#88c0d0',
    },
    tokens: {
      isDark: true,
      bgCanvas: '#2e3440',
      bgSidebar: '#272c36',
      bgHeader: '#2b303b',
      bgSurface: '#343b49',
      bgElevated: '#3b4252',
      bgHover: '#353c4a',
      bgActive: '#3a4a5a',
      bgInput: '#232831',
      bgCode: '#242933',
      bgBlockquote: '#343b49',
      borderSubtle: '#3b4252',
      borderStrong: '#4c566a',
      textPrimary: '#e5e9f0',
      textSecondary: '#d8dee9',
      textMuted: '#9aa5b8',
      textFaint: '#78849a',
      textHeading: '#eceff4',
      accent: '#88c0d0',
      accentHover: '#74b0c2',
      accentFg: '#1d222b',
      accentSoft: 'rgba(136, 192, 208, 0.2)',
      accentText: '#8fbcbb',
      accentMuted: '#7ea1b0',
      linkExternal: '#81a1c1',
      danger: '#bf616a',
      dangerHover: '#a94f58',
      dangerSoft: 'rgba(191, 97, 106, 0.18)',
      scrollbarThumb: '#434c5e',
      scrollbarThumbHover: '#546076',
      overlay: 'rgba(18, 22, 29, 0.65)',
      graphBg: '#252a34',
      graphGrid: 'rgba(216, 222, 233, 0.045)',
      graphEdge: 'rgba(165, 179, 198, 0.34)',
      graphEdgeDim: 'rgba(100, 114, 134, 0.16)',
      graphNode: '#d8dee9',
      graphNodeDim: 'rgba(165, 179, 198, 0.22)',
      graphText: '#d8dee9',
      graphTextDim: 'rgba(165, 179, 198, 0.22)',
    },
  },
  {
    id: 'solarized-dark',
    name: 'Solarized Dark',
    description: 'Warm deep teal & muted amber',
    palette: {
      background: '#002b36',
      sidebar: '#00212b',
      text: '#cbd6d6',
      accent: '#d9922b',
    },
    tokens: {
      isDark: true,
      bgCanvas: '#002b36',
      bgSidebar: '#00212b',
      bgHeader: '#002630',
      bgSurface: '#053542',
      bgElevated: '#073642',
      bgHover: '#06323e',
      bgActive: '#173b3c',
      bgInput: '#001d25',
      bgCode: '#001f27',
      bgBlockquote: '#04323e',
      borderSubtle: '#0b3d4a',
      borderStrong: '#165261',
      textPrimary: '#cbd6d6',
      textSecondary: '#b2c0c1',
      textMuted: '#839496',
      textFaint: '#5e767b',
      textHeading: '#eee8d5',
      accent: '#d9922b',
      accentHover: '#c07e1f',
      accentFg: '#14191a',
      accentSoft: 'rgba(217, 146, 43, 0.2)',
      accentText: '#e6a84c',
      accentMuted: '#b58900',
      linkExternal: '#6ab0df',
      danger: '#dc322f',
      dangerHover: '#b82522',
      dangerSoft: 'rgba(220, 50, 47, 0.16)',
      scrollbarThumb: '#124654',
      scrollbarThumbHover: '#1d5d6e',
      overlay: 'rgba(0, 16, 21, 0.68)',
      graphBg: '#002029',
      graphGrid: 'rgba(238, 232, 213, 0.042)',
      graphEdge: 'rgba(131, 148, 150, 0.36)',
      graphEdgeDim: 'rgba(88, 110, 117, 0.16)',
      graphNode: '#c3cece',
      graphNodeDim: 'rgba(131, 148, 150, 0.22)',
      graphText: '#d6dfd8',
      graphTextDim: 'rgba(131, 148, 150, 0.2)',
    },
  },
];

export function resolveThemeTokens(
  activeThemeId: string,
  customDraft: CustomThemePalette,
  savedCustomThemes: SavedCustomTheme[]
): ThemeTokens {
  const builtIn = BUILT_IN_THEMES.find((t) => t.id === (activeThemeId as BuiltInThemeId));
  if (builtIn) return builtIn.tokens;

  if (activeThemeId === 'custom') {
    return deriveThemeTokens(customDraft);
  }

  const saved = savedCustomThemes.find((t) => t.id === activeThemeId);
  if (saved) return deriveThemeTokens(saved.palette);

  return BUILT_IN_THEMES[0].tokens;
}

export function applyThemeTokensToDocument(tokens: ThemeTokens): void {
  const root = document.documentElement;
  root.classList.toggle('dark', tokens.isDark);
  root.style.colorScheme = tokens.isDark ? 'dark' : 'light';

  const vars: Record<string, string> = {
    '--bg-canvas': tokens.bgCanvas,
    '--bg-sidebar': tokens.bgSidebar,
    '--bg-header': tokens.bgHeader,
    '--bg-surface': tokens.bgSurface,
    '--bg-elevated': tokens.bgElevated,
    '--bg-hover': tokens.bgHover,
    '--bg-active': tokens.bgActive,
    '--bg-input': tokens.bgInput,
    '--bg-code': tokens.bgCode,
    '--bg-blockquote': tokens.bgBlockquote,
    '--border-subtle': tokens.borderSubtle,
    '--border-strong': tokens.borderStrong,
    '--text-primary': tokens.textPrimary,
    '--text-secondary': tokens.textSecondary,
    '--text-muted': tokens.textMuted,
    '--text-faint': tokens.textFaint,
    '--text-heading': tokens.textHeading,
    '--accent': tokens.accent,
    '--accent-hover': tokens.accentHover,
    '--accent-fg': tokens.accentFg,
    '--accent-soft': tokens.accentSoft,
    '--accent-text': tokens.accentText,
    '--accent-muted': tokens.accentMuted,
    '--link-external': tokens.linkExternal,
    '--danger': tokens.danger,
    '--danger-hover': tokens.dangerHover,
    '--danger-soft': tokens.dangerSoft,
    '--scrollbar-thumb': tokens.scrollbarThumb,
    '--scrollbar-thumb-hover': tokens.scrollbarThumbHover,
    '--overlay': tokens.overlay,
    '--graph-bg': tokens.graphBg,
    '--graph-grid': tokens.graphGrid,
    '--graph-edge': tokens.graphEdge,
    '--graph-edge-dim': tokens.graphEdgeDim,
    '--graph-node': tokens.graphNode,
    '--graph-node-dim': tokens.graphNodeDim,
    '--graph-text': tokens.graphText,
    '--graph-text-dim': tokens.graphTextDim,
    '--glass-sidebar': tokens.bgSidebar,
    '--glass-header': tokens.bgHeader,
    '--glass-surface': tokens.bgSurface,
    '--glass-elevated': tokens.bgElevated,
  };

  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
