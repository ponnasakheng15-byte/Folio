import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Database,
  FileArchive,
  FileJson,
  FileText,
  Palette,
  RotateCcw,
  Save,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  CustomThemePalette,
  FontChoice,
  SettingsTab,
} from '../types/settings';
import { BUILT_IN_THEMES, normalizeHexColor } from '../utils/themes';
import { resolveFontCss, sanitizeFontName } from '../utils/settings';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  settings: AppSettings;
  vaultStats: {
    notes: number;
    folders: number;
    words: number;
    storageKb: string;
  };
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveCustomTheme: (name: string, palette: CustomThemePalette) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  onExportZip: () => void;
  onExportJson: () => void;
  onExportCombinedMd: () => void;
  onResetSettings: () => void;
  onResetVaultRequest: () => void;
}

const FONT_OPTIONS: { id: FontChoice; label: string }[] = [
  { id: 'sans', label: 'Sans-serif' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Monospace' },
  { id: 'custom', label: 'Custom Font' },
];

const TABS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'editor', label: 'Editor', icon: Type },
  { id: 'data', label: 'Data & Storage', icon: Database },
];

export function SettingsModal({
  open,
  initialTab = 'appearance',
  settings,
  vaultStats,
  onClose,
  onUpdateSettings,
  onSaveCustomTheme,
  onDeleteCustomTheme,
  onExportZip,
  onExportJson,
  onExportCombinedMd,
  onResetSettings,
  onResetVaultRequest,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [customThemeName, setCustomThemeName] = useState('');
  const { rendered, phase } = useAnimatedPresence(open, 300);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!rendered) return null;

  const updateDraftColor = (key: keyof CustomThemePalette, value: string) => {
    const nextDraft: CustomThemePalette = {
      ...settings.customDraft,
      [key]: value,
    };
    onUpdateSettings({
      customDraft: nextDraft,
      activeThemeId: 'custom',
    });
  };

  const handleSaveTheme = (e: FormEvent) => {
    e.preventDefault();
    const label = customThemeName.trim() || `Custom ${settings.savedCustomThemes.length + 1}`;
    onSaveCustomTheme(label, {
      background: normalizeHexColor(settings.customDraft.background, '#1a1b26'),
      sidebar: normalizeHexColor(settings.customDraft.sidebar, '#16161e'),
      text: normalizeHexColor(settings.customDraft.text, '#c0caf5'),
      accent: normalizeHexColor(settings.customDraft.accent, '#7aa2f7'),
    });
    setCustomThemeName('');
  };

  const previewEditorFont = resolveFontCss(
    settings.editorFontFamily,
    settings.editorCustomFont,
    true
  );

  const safeUiFont = sanitizeFontName(settings.uiCustomFont);
  const safeEditorFont = sanitizeFontName(settings.editorCustomFont);

  return (
    <div
      role="presentation"
      onClick={onClose}
      className={`${
        phase === 'closing' ? 'animate-backdrop-exit pointer-events-none' : 'animate-backdrop'
      } fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] p-3 sm:p-6 backdrop-blur-[2px]`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`${
          phase === 'closing' ? 'animate-modal-exit' : 'animate-modal'
        } flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-2xl shadow-black/40 sm:h-[580px] sm:flex-row`}
      >
        {/* Left Tab Navigation */}
        <nav
          aria-label="Settings sections"
          className="flex shrink-0 flex-row gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2 sm:w-52 sm:flex-col sm:border-r sm:border-b-0 sm:p-3"
        >
          <div className="hidden px-2.5 pt-1 pb-2.5 text-xs font-medium text-[var(--text-muted)] sm:block">
            <h2 id="settings-modal-title" className="text-sm font-semibold text-[var(--text-heading)]">
              Settings
            </h2>
          </div>

          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 sm:flex-none sm:justify-start sm:gap-2 sm:px-3 sm:text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 ${
                    active ? 'text-[var(--accent-text)]' : 'text-[var(--text-faint)]'
                  }`}
                />
                {tab.id === 'data' ? (
                  <>
                    <span className="sm:hidden">Data</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </>
                ) : (
                  <span>{tab.label}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Panel Body */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
            <h3 className="text-sm font-semibold text-[var(--text-heading)]">
              {TABS.find((t) => t.id === activeTab)?.label}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="animate-pane flex-1 overflow-y-auto p-4 sm:p-5" key={activeTab}>
            {activeTab === 'appearance' && (
              <div className="space-y-6">
                {/* Built-in Theme Selector */}
                <section>
                  <div className="mb-3">
                    <h4 className="text-[13px] font-semibold text-[var(--text-heading)]">Theme Preset</h4>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Changes apply immediately and persist locally.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {BUILT_IN_THEMES.map((preset) => {
                      const selected = settings.activeThemeId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onUpdateSettings({ activeThemeId: preset.id })}
                          aria-pressed={selected}
                          className={`group flex items-start gap-3 rounded-lg border p-3 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--bg-active)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {/* Mini Theme Swatch */}
                          <div
                            aria-hidden="true"
                            className="flex h-10 w-12 shrink-0 overflow-hidden rounded border"
                            style={{
                              backgroundColor: preset.palette.background,
                              borderColor: preset.tokens.borderStrong,
                            }}
                          >
                            <div
                              className="h-full w-3.5"
                              style={{ backgroundColor: preset.palette.sidebar }}
                            />
                            <div className="flex flex-1 flex-col justify-center gap-1 px-1.5">
                              <div
                                className="h-1 w-full rounded-full"
                                style={{ backgroundColor: preset.palette.accent }}
                              />
                              <div
                                className="h-1 w-4/5 rounded-full opacity-75"
                                style={{ backgroundColor: preset.palette.text }}
                              />
                              <div
                                className="h-1 w-3/5 rounded-full opacity-45"
                                style={{ backgroundColor: preset.palette.text }}
                              />
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-[13px] font-medium text-[var(--text-heading)]">
                                {preset.name}
                              </span>
                              {selected && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                              {preset.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Saved Custom Themes */}
                {settings.savedCustomThemes.length > 0 && (
                  <section className="border-t border-[var(--border-subtle)] pt-5">
                    <h4 className="mb-2.5 text-[13px] font-semibold text-[var(--text-heading)]">
                      Saved Custom Themes
                    </h4>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {settings.savedCustomThemes.map((saved) => {
                        const selected = settings.activeThemeId === saved.id;
                        return (
                          <div
                            key={saved.id}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors duration-150 ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--bg-active)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  activeThemeId: saved.id,
                                  customDraft: saved.palette,
                                })
                              }
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <span
                                aria-hidden="true"
                                className="flex h-5 w-8 shrink-0 overflow-hidden rounded border border-[var(--border-strong)]"
                              >
                                <span
                                  className="h-full w-1/3"
                                  style={{ backgroundColor: saved.palette.sidebar }}
                                />
                                <span
                                  className="h-full w-1/3"
                                  style={{ backgroundColor: saved.palette.background }}
                                />
                                <span
                                  className="h-full w-1/3"
                                  style={{ backgroundColor: saved.palette.accent }}
                                />
                              </span>
                              <span className="truncate text-[13px] font-medium text-[var(--text-heading)]">
                                {saved.name}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomTheme(saved.id)}
                              aria-label={`Delete custom theme "${saved.name}"`}
                              className="rounded p-1 text-[var(--text-faint)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Custom Theme Builder */}
                <section className="border-t border-[var(--border-subtle)] pt-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <h4 className="text-[13px] font-semibold text-[var(--text-heading)]">
                        Custom Theme Builder
                      </h4>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Adjusting any color previews your custom theme live.
                      </p>
                    </div>
                    {settings.activeThemeId !== 'custom' && (
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ activeThemeId: 'custom' })}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                      >
                        Use Custom
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {(
                      [
                        { key: 'background', label: 'Background' },
                        { key: 'sidebar', label: 'Sidebar' },
                        { key: 'text', label: 'Text' },
                        { key: 'accent', label: 'Accent' },
                      ] as const
                    ).map(({ key, label }) => (
                      <label
                        key={key}
                        className="flex flex-col gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
                      >
                        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={normalizeHexColor(settings.customDraft[key], '#1e1e1e')}
                            onChange={(e) => updateDraftColor(key, e.target.value)}
                            aria-label={`${label} color`}
                            className="h-7 w-8 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-transparent p-0"
                          />
                          <span className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                            {settings.customDraft[key].toUpperCase()}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>

                  <form onSubmit={handleSaveTheme} className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={customThemeName}
                      onChange={(e) => setCustomThemeName(e.target.value)}
                      placeholder="Theme name (e.g. Midnight Pine)"
                      aria-label="Custom theme name"
                      maxLength={36}
                      className="min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--accent-fg)] transition-colors duration-150 hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save Custom Theme</span>
                    </button>
                  </form>
                </section>

                {/* Interface Font */}
                <section className="border-t border-[var(--border-subtle)] pt-5">
                  <div className="mb-2.5">
                    <h4 className="text-[13px] font-semibold text-[var(--text-heading)]">
                      Interface Font
                    </h4>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Applies to sidebars, toolbars, modals, and navigation.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {FONT_OPTIONS.map((opt) => {
                      const active = settings.uiFontFamily === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ uiFontFamily: opt.id })}
                          aria-pressed={active}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {settings.uiFontFamily === 'custom' && (
                    <div className="mt-2.5">
                      <input
                        type="text"
                        value={settings.uiCustomFont}
                        onChange={(e) => onUpdateSettings({ uiCustomFont: e.target.value })}
                        placeholder="Google Font name (e.g. Manrope, Plus Jakarta Sans)"
                        aria-label="Custom interface Google Font name"
                        className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      {settings.uiCustomFont.trim() && !safeUiFont && (
                        <p className="mt-1 text-xs text-[var(--danger)]">
                          Enter letters, numbers, spaces, or hyphens only.
                        </p>
                      )}
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === 'editor' && (
              <div className="space-y-4">
                {/* Editor Font */}
                <section>
                  <div className="mb-2.5">
                    <h4 className="text-[13px] font-semibold text-[var(--text-heading)]">
                      Editor & Note Font
                    </h4>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Independent from the interface font — used in both editor and preview.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {FONT_OPTIONS.map((opt) => {
                      const active = settings.editorFontFamily === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ editorFontFamily: opt.id })}
                          aria-pressed={active}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {settings.editorFontFamily === 'custom' && (
                    <div className="mt-2.5">
                      <input
                        type="text"
                        value={settings.editorCustomFont}
                        onChange={(e) => onUpdateSettings({ editorCustomFont: e.target.value })}
                        placeholder="Google Font name (e.g. Source Serif 4, IBM Plex Mono)"
                        aria-label="Custom editor Google Font name"
                        className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      {settings.editorCustomFont.trim() && !safeEditorFont && (
                        <p className="mt-1 text-xs text-[var(--danger)]">
                          Enter letters, numbers, spaces, or hyphens only.
                        </p>
                      )}
                    </div>
                  )}
                </section>

                {/* Base Font Size */}
                <section className="border-t border-[var(--border-subtle)] pt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <label
                      htmlFor="editor-font-size-slider"
                      className="text-[13px] font-semibold text-[var(--text-heading)]"
                    >
                      Base Font Size
                    </label>
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {settings.baseFontSize}px
                    </span>
                  </div>
                  <input
                    id="editor-font-size-slider"
                    type="range"
                    min={12}
                    max={22}
                    step={1}
                    value={settings.baseFontSize}
                    onChange={(e) => onUpdateSettings({ baseFontSize: Number(e.target.value) })}
                    className="folio-slider w-full"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[11px] text-[var(--text-faint)] tabular-nums">
                    <span>12px</span>
                    <span>17px</span>
                    <span>22px</span>
                  </div>
                </section>

                {/* Line Height */}
                <section className="border-t border-[var(--border-subtle)] pt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <label
                      htmlFor="editor-line-height-slider"
                      className="text-[13px] font-semibold text-[var(--text-heading)]"
                    >
                      Line Height
                    </label>
                    <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      {settings.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="editor-line-height-slider"
                    type="range"
                    min={1.2}
                    max={2.0}
                    step={0.05}
                    value={settings.lineHeight}
                    onChange={(e) => onUpdateSettings({ lineHeight: Number(e.target.value) })}
                    className="folio-slider w-full"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[11px] text-[var(--text-faint)] tabular-nums">
                    <span>1.20</span>
                    <span>1.60</span>
                    <span>2.00</span>
                  </div>
                </section>

                {/* Max Line Width */}
                <section className="border-t border-[var(--border-subtle)] pt-4">
                  <div className="mb-2.5">
                    <h4 className="text-[13px] font-semibold text-[var(--text-heading)]">
                      Max Line Width
                    </h4>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Choose a comfortable centered reading column or expand across the full pane.
                    </p>
                  </div>
                  <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ lineWidthMode: 'readable' })}
                      aria-pressed={settings.lineWidthMode === 'readable'}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        settings.lineWidthMode === 'readable'
                          ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Readable Column (72ch)
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ lineWidthMode: 'full' })}
                      aria-pressed={settings.lineWidthMode === 'full'}
                      className={`rounded px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        settings.lineWidthMode === 'full'
                          ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Full Width
                    </button>
                  </div>
                </section>

                {/* Live Typography Preview */}
                <section className="border-t border-[var(--border-subtle)] pt-4">
                  <h4 className="mb-2 text-xs font-medium text-[var(--text-muted)]">
                    Live Preview
                  </h4>
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
                    <p
                      style={{
                        fontFamily: previewEditorFont,
                        fontSize: `${settings.baseFontSize}px`,
                        lineHeight: settings.lineHeight,
                      }}
                      className="text-[var(--text-primary)]"
                    >
                      Good notes aren&apos;t collected in isolation — they connect through{' '}
                      <span className="font-medium text-[var(--accent-text)] underline underline-offset-4">
                        [[wiki-links]]
                      </span>{' '}
                      into a lasting network you can think inside.
                    </p>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'data' && (
              <div className="space-y-4">
                {/* Vault Storage Overview */}
                <section>
                  <h4 className="mb-2.5 text-[13px] font-semibold text-[var(--text-heading)]">
                    Local Storage Summary
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[
                      { label: 'Notes', value: vaultStats.notes },
                      { label: 'Folders', value: vaultStats.folders },
                      { label: 'Words', value: vaultStats.words.toLocaleString() },
                      { label: 'Storage', value: `${vaultStats.storageKb} KB` },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2"
                      >
                        <div className="text-xs text-[var(--text-muted)]">{stat.label}</div>
                        <div className="mt-0.5 font-mono text-base font-semibold text-[var(--text-heading)] tabular-nums">
                          {stat.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Exports */}
                <section className="border-t border-[var(--border-subtle)] pt-4">
                  <h4 className="mb-1 text-[13px] font-semibold text-[var(--text-heading)]">
                    Export Vault
                  </h4>
                  <p className="mb-2.5 text-xs text-[var(--text-muted)]">
                    Back up all notes and folders locally. Everything stays strictly on your device.
                  </p>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={onExportZip}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    >
                      <span className="flex items-center gap-3">
                        <FileArchive className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                        <span>
                          <span className="block text-[13px] font-medium text-[var(--text-heading)]">
                            Export All Notes as Markdown ZIP
                          </span>
                          <span className="block text-xs text-[var(--text-muted)]">
                            Preserves folder hierarchy with individual .md files
                          </span>
                        </span>
                      </span>
                      <span className="font-mono text-xs text-[var(--text-muted)]">.zip</span>
                    </button>

                    <button
                      type="button"
                      onClick={onExportJson}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    >
                      <span className="flex items-center gap-3">
                        <FileJson className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                        <span>
                          <span className="block text-[13px] font-medium text-[var(--text-heading)]">
                            Export All Notes as JSON
                          </span>
                          <span className="block text-xs text-[var(--text-muted)]">
                            Complete backup including folder structure & timestamps
                          </span>
                        </span>
                      </span>
                      <span className="font-mono text-xs text-[var(--text-muted)]">.json</span>
                    </button>

                    <button
                      type="button"
                      onClick={onExportCombinedMd}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    >
                      <span className="flex items-center gap-3">
                        <FileText className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                        <span>
                          <span className="block text-[13px] font-medium text-[var(--text-heading)]">
                            Export Combined Markdown
                          </span>
                          <span className="block text-xs text-[var(--text-muted)]">
                            Single concatenated .md file containing all notes
                          </span>
                        </span>
                      </span>
                      <span className="font-mono text-xs text-[var(--text-muted)]">.md</span>
                    </button>
                  </div>
                </section>

                {/* Resets */}
                <section className="border-t border-[var(--border-subtle)] pt-4">
                  <h4 className="mb-1 text-[13px] font-semibold text-[var(--text-heading)]">
                    Reset
                  </h4>
                  <p className="mb-2.5 text-xs text-[var(--text-muted)]">
                    Restore default appearance/typography preferences or reset your notes to the initial samples.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onResetSettings}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset Settings to Defaults</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onResetVaultRequest();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3.5 py-2 text-xs font-medium text-[var(--danger)] transition-colors duration-150 hover:bg-[var(--danger)] hover:text-white whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Reset Sample Notes</span>
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
