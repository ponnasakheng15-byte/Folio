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
  const background = normalizeHexColor(palette.background, '#1e1e1e');
  const sidebar = normalizeHexColor(palette.sidebar, '#18181a');
  const text = normalizeHexColor(palette.text, '#dcddde');
  const accent = normalizeHexColor(palette.accent, '#7c3aed');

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
    description: 'Deep charcoal & purple accent',
    palette: {
      background: '#1e1e1e',
      sidebar: '#18181a',
      text: '#dcddde',
      accent: '#7c3aed',
    },
    tokens: {
      isDark: true,
      bgCanvas: '#1e1e1e',
      bgSidebar: '#18181a',
      bgHeader: '#1b1b1e',
      bgSurface: '#232327',
      bgElevated: '#26262b',
      bgHover: '#252529',
      bgActive: '#2c2838',
      bgInput: '#202024',
      bgCode: '#161618',
      bgBlockquote: '#232327',
      borderSubtle: '#2d2d2d',
      borderStrong: '#3a3a42',
      textPrimary: '#dcddde',
      textSecondary: '#c4c6ce',
      textMuted: '#8f9299',
      textFaint: '#6f727d',
      textHeading: '#f3f4f6',
      accent: '#7c3aed',
      accentHover: '#6d28d9',
      accentFg: '#ffffff',
      accentSoft: 'rgba(124, 58, 237, 0.2)',
      accentText: '#a78bfa',
      accentMuted: '#8b7ec2',
      linkExternal: '#93c5fd',
      danger: '#dc2626',
      dangerHover: '#b91c1c',
      dangerSoft: 'rgba(239, 68, 68, 0.14)',
      scrollbarThumb: '#34343b',
      scrollbarThumbHover: '#484852',
      overlay: 'rgba(0, 0, 0, 0.65)',
      graphBg: '#161618',
      graphGrid: 'rgba(255, 255, 255, 0.038)',
      graphEdge: 'rgba(148, 150, 162, 0.35)',
      graphEdgeDim: 'rgba(90, 92, 102, 0.16)',
      graphNode: '#c5c7d0',
      graphNodeDim: 'rgba(140, 142, 154, 0.24)',
      graphText: '#c0c2cb',
      graphTextDim: 'rgba(160, 162, 172, 0.2)',
    },
  },
  {
    id: 'clean-light',
    name: 'Clean Light',
    description: 'Crisp off-white & soft slate',
    palette: {
      background: '#f8fafc',
      sidebar: '#f1f5f9',
      text: '#1e293b',
      accent: '#4f46e5',
    },
    tokens: {
      isDark: false,
      bgCanvas: '#f8fafc',
      bgSidebar: '#f1f5f9',
      bgHeader: '#f4f7fa',
      bgSurface: '#ffffff',
      bgElevated: '#ffffff',
      bgHover: '#e5ebf2',
      bgActive: '#e0e7ff',
      bgInput: '#ffffff',
      bgCode: '#eef2f6',
      bgBlockquote: '#f1f5f9',
      borderSubtle: '#e2e8f0',
      borderStrong: '#cbd5e1',
      textPrimary: '#1e293b',
      textSecondary: '#334155',
      textMuted: '#64748b',
      textFaint: '#94a3b8',
      textHeading: '#0f172a',
      accent: '#4f46e5',
      accentHover: '#4338ca',
      accentFg: '#ffffff',
      accentSoft: 'rgba(79, 70, 229, 0.12)',
      accentText: '#4338ca',
      accentMuted: '#6366f1',
      linkExternal: '#2563eb',
      danger: '#dc2626',
      dangerHover: '#b91c1c',
      dangerSoft: 'rgba(220, 38, 38, 0.1)',
      scrollbarThumb: '#cbd5e1',
      scrollbarThumbHover: '#94a3b8',
      overlay: 'rgba(15, 23, 42, 0.36)',
      graphBg: '#f4f6f9',
      graphGrid: 'rgba(15, 23, 42, 0.06)',
      graphEdge: 'rgba(71, 85, 105, 0.32)',
      graphEdgeDim: 'rgba(148, 163, 184, 0.16)',
      graphNode: '#475569',
      graphNodeDim: 'rgba(148, 163, 184, 0.25)',
      graphText: '#334155',
      graphTextDim: 'rgba(100, 116, 139, 0.25)',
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
  };

  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
