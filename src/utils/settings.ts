import type { AppSettings, FontChoice } from '../types/settings';
import {
  DEFAULT_SYNTAX_PALETTE_ID,
  SYNTAX_PALETTE_PRESETS,
  getPresetSyntaxColors,
  type SyntaxPaletteId,
} from './markdownHighlight';
import { normalizeHexColor } from './themes';

export const SETTINGS_STORAGE_KEY = 'folio-settings-v1';
export const HARDWARE_ACCEL_STORAGE_KEY = 'folio-hardware-acceleration';

export const DEFAULT_SETTINGS: AppSettings = {
  activeThemeId: 'obsidian-dark',
  customDraft: {
    background: '#1a1b26',
    sidebar: '#16161e',
    text: '#c0caf5',
    accent: '#7aa2f7',
  },
  savedCustomThemes: [],
  uiFontFamily: 'mono',
  uiCustomFont: '',
  editorFontFamily: 'mono',
  editorCustomFont: '',
  baseFontSize: 14,
  lineHeight: 1.7,
  lineWidthMode: 'readable',
  autoFormatCode: false,
  spellcheckMode: 'suggest',
  customDictionary: [],
  syntaxHighlightEnabled: true,
  syntaxPaletteId: DEFAULT_SYNTAX_PALETTE_ID,
  customSyntaxColors: getPresetSyntaxColors(DEFAULT_SYNTAX_PALETTE_ID, true),
  showQuickAccessOnHome: true,
  hardwareAcceleration: true,
};

const SAFE_FONT_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9\s-]{0,48}$/;

export function sanitizeFontName(input: string): string {
  const cleaned = input.trim().replace(/\s+/g, ' ');
  return SAFE_FONT_NAME_REGEX.test(cleaned) ? cleaned : '';
}

const TYPIQAL_MONO_STACK =
  '"Typiqal Mono", "Space Mono", "Kdam Thmor Pro", "IBM Plex Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export function resolveFontCss(choice: FontChoice, customFontName: string, _isEditor = false): string {
  switch (choice) {
    case 'serif':
      return '"Lora", "Georgia", "Kdam Thmor Pro", "Times New Roman", serif';
    case 'sans':
      return '"DM Sans", "Kdam Thmor Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    case 'custom': {
      const safe = sanitizeFontName(customFontName);
      if (safe) {
        return `"${safe}", ${TYPIQAL_MONO_STACK}`;
      }
      return TYPIQAL_MONO_STACK;
    }
    case 'mono':
    default:
      return TYPIQAL_MONO_STACK;
  }
}

export function buildGoogleFontUrl(fontName: string): string | null {
  const safe = sanitizeFontName(fontName);
  if (!safe) return null;
  const encoded = encodeURIComponent(safe).replace(/%20/g, '+');
  return `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap`;
}

export function ensureGoogleFontLoaded(fontName: string): void {
  if (typeof document === 'undefined') return;
  const safe = sanitizeFontName(fontName);
  if (!safe) return;
  const id = `folio-gfont-${safe.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;
  const href = buildGoogleFontUrl(safe);
  if (!href) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

export function applyTypographyToDocument(settings: AppSettings): void {
  const root = document.documentElement;
  const uiFont = resolveFontCss(settings.uiFontFamily, settings.uiCustomFont, false);
  const editorFont = resolveFontCss(settings.editorFontFamily, settings.editorCustomFont, true);

  root.style.setProperty('--font-ui', uiFont);
  root.style.setProperty('--font-editor', editorFont);
  root.style.setProperty('--editor-font-size', `${Math.max(12, Math.min(22, settings.baseFontSize))}px`);
  root.style.setProperty('--editor-line-height', String(Math.max(1.2, Math.min(2.0, settings.lineHeight))));
  root.style.setProperty('--editor-max-width', settings.lineWidthMode === 'full' ? '100%' : '72ch');

  if (settings.uiFontFamily === 'serif' || settings.editorFontFamily === 'serif') {
    ensureGoogleFontLoaded('Lora');
  }
  if (settings.uiFontFamily === 'custom' && settings.uiCustomFont) {
    ensureGoogleFontLoaded(settings.uiCustomFont);
  }
  if (settings.editorFontFamily === 'custom' && settings.editorCustomFont) {
    ensureGoogleFontLoaded(settings.editorCustomFont);
  }
}

export function applySyntaxColorsToDocument(settings: AppSettings, isDark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const resolved =
    settings.syntaxPaletteId === 'custom'
      ? settings.customSyntaxColors
      : getPresetSyntaxColors(settings.syntaxPaletteId, isDark);

  root.style.setProperty('--md-h', resolved.headings);
  root.style.setProperty('--md-em', resolved.emphasis);
  root.style.setProperty('--md-link', resolved.links);
  root.style.setProperty('--md-tag', resolved.tags);
  root.style.setProperty('--md-list', resolved.listsCode);
  root.style.setProperty('--md-underline', resolved.underline);
  root.style.setProperty('--md-strike', resolved.strikethrough);
  root.style.setProperty('--md-highlight', resolved.highlight);
}

export function applyHardwareAccelerationToDocument(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.hwAccel = enabled ? 'on' : 'off';
  try {
    window.localStorage.setItem(HARDWARE_ACCEL_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function parseSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const s = raw as Partial<AppSettings>;

  const validFont = (v: unknown): FontChoice =>
    v === 'sans' || v === 'serif' || v === 'mono' || v === 'custom' ? v : 'mono';

  const customDraft = s.customDraft && typeof s.customDraft === 'object'
    ? {
        background: normalizeHexColor(String(s.customDraft.background ?? ''), DEFAULT_SETTINGS.customDraft.background),
        sidebar: normalizeHexColor(String(s.customDraft.sidebar ?? ''), DEFAULT_SETTINGS.customDraft.sidebar),
        text: normalizeHexColor(String(s.customDraft.text ?? ''), DEFAULT_SETTINGS.customDraft.text),
        accent: normalizeHexColor(String(s.customDraft.accent ?? ''), DEFAULT_SETTINGS.customDraft.accent),
      }
    : DEFAULT_SETTINGS.customDraft;

  const savedCustomThemes = Array.isArray(s.savedCustomThemes)
    ? s.savedCustomThemes
        .filter(
          (item): item is NonNullable<AppSettings['savedCustomThemes']>[number] =>
            Boolean(item) &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            Boolean(item.palette) &&
            typeof item.palette === 'object'
        )
        .map((item) => ({
          id: item.id,
          name: item.name.trim().slice(0, 40) || 'Custom Theme',
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
          palette: {
            background: normalizeHexColor(item.palette.background, DEFAULT_SETTINGS.customDraft.background),
            sidebar: normalizeHexColor(item.palette.sidebar, DEFAULT_SETTINGS.customDraft.sidebar),
            text: normalizeHexColor(item.palette.text, DEFAULT_SETTINGS.customDraft.text),
            accent: normalizeHexColor(item.palette.accent, DEFAULT_SETTINGS.customDraft.accent),
          },
        }))
    : [];

  return {
    activeThemeId: typeof s.activeThemeId === 'string' ? s.activeThemeId : DEFAULT_SETTINGS.activeThemeId,
    customDraft,
    savedCustomThemes,
    uiFontFamily: validFont(s.uiFontFamily),
    uiCustomFont: typeof s.uiCustomFont === 'string' ? s.uiCustomFont : '',
    editorFontFamily: validFont(s.editorFontFamily),
    editorCustomFont: typeof s.editorCustomFont === 'string' ? s.editorCustomFont : '',
    baseFontSize:
      typeof s.baseFontSize === 'number' && Number.isFinite(s.baseFontSize)
        ? Math.max(12, Math.min(22, Math.round(s.baseFontSize)))
        : DEFAULT_SETTINGS.baseFontSize,
    lineHeight:
      typeof s.lineHeight === 'number' && Number.isFinite(s.lineHeight)
        ? Math.max(1.2, Math.min(2.0, Number(s.lineHeight.toFixed(2))))
        : DEFAULT_SETTINGS.lineHeight,
    lineWidthMode: s.lineWidthMode === 'full' ? 'full' : 'readable',
    autoFormatCode: Boolean(s.autoFormatCode),
    spellcheckMode: s.spellcheckMode === 'autocorrect' ? 'autocorrect' : 'suggest',
    customDictionary: Array.isArray(s.customDictionary)
      ? Array.from(
          new Set(
            s.customDictionary
              .filter((w): w is string => typeof w === 'string')
              .map((w) => w.trim().toLowerCase())
              .filter(Boolean)
          )
        )
      : [],
    syntaxHighlightEnabled:
      typeof s.syntaxHighlightEnabled === 'boolean'
        ? s.syntaxHighlightEnabled
        : DEFAULT_SETTINGS.syntaxHighlightEnabled,
    syntaxPaletteId: ((): SyntaxPaletteId => {
      const id = s.syntaxPaletteId;
      if (id === 'custom' || SYNTAX_PALETTE_PRESETS.some((p) => p.id === id)) {
        return id as SyntaxPaletteId;
      }
      return DEFAULT_SYNTAX_PALETTE_ID;
    })(),
    customSyntaxColors:
      s.customSyntaxColors && typeof s.customSyntaxColors === 'object'
        ? {
            headings: normalizeHexColor(
              String(s.customSyntaxColors.headings ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.headings
            ),
            emphasis: normalizeHexColor(
              String(s.customSyntaxColors.emphasis ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.emphasis
            ),
            links: normalizeHexColor(
              String(s.customSyntaxColors.links ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.links
            ),
            tags: normalizeHexColor(
              String(s.customSyntaxColors.tags ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.tags
            ),
            listsCode: normalizeHexColor(
              String(s.customSyntaxColors.listsCode ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.listsCode
            ),
            underline: normalizeHexColor(
              String(s.customSyntaxColors.underline ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.underline
            ),
            strikethrough: normalizeHexColor(
              String(s.customSyntaxColors.strikethrough ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.strikethrough
            ),
            highlight: normalizeHexColor(
              String(s.customSyntaxColors.highlight ?? ''),
              DEFAULT_SETTINGS.customSyntaxColors.highlight
            ),
          }
        : DEFAULT_SETTINGS.customSyntaxColors,
    showQuickAccessOnHome:
      typeof s.showQuickAccessOnHome === 'boolean'
        ? s.showQuickAccessOnHome
        : DEFAULT_SETTINGS.showQuickAccessOnHome,
    hardwareAcceleration:
      typeof s.hardwareAcceleration === 'boolean'
        ? s.hardwareAcceleration
        : DEFAULT_SETTINGS.hardwareAcceleration,
  };
}

export function loadInitialSettings(): AppSettings {
  try {
    const hwRaw = window.localStorage.getItem(HARDWARE_ACCEL_STORAGE_KEY);
    const hwOverride = hwRaw === 'false' ? false : hwRaw === 'true' ? true : undefined;
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return hwOverride !== undefined
        ? { ...DEFAULT_SETTINGS, hardwareAcceleration: hwOverride }
        : DEFAULT_SETTINGS;
    }
    const parsed = parseSettings(JSON.parse(raw));
    return hwOverride !== undefined ? { ...parsed, hardwareAcceleration: hwOverride } : parsed;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
