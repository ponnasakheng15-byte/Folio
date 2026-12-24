export type BuiltInThemeId = 'obsidian-dark' | 'clean-light' | 'nord' | 'solarized-dark';

export interface CustomThemePalette {
  background: string;
  sidebar: string;
  text: string;
  accent: string;
}

export interface SavedCustomTheme {
  id: string;
  name: string;
  palette: CustomThemePalette;
  createdAt: number;
}

export type FontChoice = 'sans' | 'serif' | 'mono' | 'custom';

export type LineWidthMode = 'readable' | 'full';

export type SettingsTab = 'appearance' | 'editor' | 'data';

export type SaveStatus = 'saved' | 'saving';

export interface AppSettings {
  activeThemeId: string; // BuiltInThemeId | 'custom' | saved custom theme id
  customDraft: CustomThemePalette;
  savedCustomThemes: SavedCustomTheme[];
  uiFontFamily: FontChoice;
  uiCustomFont: string;
  editorFontFamily: FontChoice;
  editorCustomFont: string;
  baseFontSize: number; // 12 - 22
  lineHeight: number; // 1.2 - 2.0
  lineWidthMode: LineWidthMode;
}

export interface ThemeTokens {
  isDark: boolean;
  bgCanvas: string;
  bgSidebar: string;
  bgHeader: string;
  bgSurface: string;
  bgElevated: string;
  bgHover: string;
  bgActive: string;
  bgInput: string;
  bgCode: string;
  bgBlockquote: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textFaint: string;
  textHeading: string;
  accent: string;
  accentHover: string;
  accentFg: string;
  accentSoft: string;
  accentText: string;
  accentMuted: string;
  linkExternal: string;
  danger: string;
  dangerHover: string;
  dangerSoft: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;
  overlay: string;
  graphBg: string;
  graphGrid: string;
  graphEdge: string;
  graphEdgeDim: string;
  graphNode: string;
  graphNodeDim: string;
  graphText: string;
  graphTextDim: string;
}

export interface ThemePresetDefinition {
  id: BuiltInThemeId;
  name: string;
  description: string;
  palette: CustomThemePalette;
  tokens: ThemeTokens;
}
