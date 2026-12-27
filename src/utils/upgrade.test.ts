import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_THEMES,
  contrastTextFor,
  deriveThemeTokens,
  normalizeHexColor,
  resolveThemeTokens,
} from './themes';
import {
  DEFAULT_SETTINGS,
  buildGoogleFontUrl,
  parseSettings,
  resolveFontCss,
  sanitizeFontName,
} from './settings';
import { buildNotesZipEntries, buildZipArchive, crc32 } from './zip';
import { createSeedVault } from '../data/seed';

test('built-in themes expose 4 distinct presets with light and dark polarity', () => {
  assert.equal(BUILT_IN_THEMES.length, 4);
  const ids = BUILT_IN_THEMES.map((t) => t.id);
  assert.deepEqual(ids, ['obsidian-dark', 'clean-light', 'nord', 'solarized-dark']);
  assert.equal(BUILT_IN_THEMES.find((t) => t.id === 'clean-light')?.tokens.isDark, false);
  assert.equal(BUILT_IN_THEMES.find((t) => t.id === 'obsidian-dark')?.tokens.isDark, true);
  assert.equal(BUILT_IN_THEMES.find((t) => t.id === 'nord')?.tokens.isDark, true);
  assert.equal(BUILT_IN_THEMES.find((t) => t.id === 'solarized-dark')?.tokens.isDark, true);
});

test('deriveThemeTokens adapts light/dark contrast automatically', () => {
  const darkTokens = deriveThemeTokens({
    background: '#111827',
    sidebar: '#0b1220',
    text: '#e5e7eb',
    accent: '#22d3ee',
  });
  assert.equal(darkTokens.isDark, true);
  assert.equal(darkTokens.accentFg, '#111827'); // dark text on bright cyan

  const lightTokens = deriveThemeTokens({
    background: '#fafaf9',
    sidebar: '#f5f5f4',
    text: '#1c1917',
    accent: '#4f46e5',
  });
  assert.equal(lightTokens.isDark, false);
  assert.equal(lightTokens.accentFg, '#ffffff');
  assert.equal(normalizeHexColor('#abc', '#000000'), '#aabbcc');
  assert.equal(contrastTextFor('#ffffff'), '#111827');
});

test('resolveThemeTokens resolves built-in, draft custom, and saved custom themes', () => {
  const saved = [
    {
      id: 'custom-1',
      name: 'Forest',
      createdAt: 1,
      palette: { background: '#14201a', sidebar: '#101a15', text: '#d8e6de', accent: '#34d399' },
    },
  ];
  assert.equal(resolveThemeTokens('nord', DEFAULT_SETTINGS.customDraft, saved).bgCanvas, '#2e3440');
  assert.equal(resolveThemeTokens('custom-1', DEFAULT_SETTINGS.customDraft, saved).bgCanvas, '#14201a');
  assert.equal(resolveThemeTokens('custom', { background: '#222222', sidebar: '#111111', text: '#eeeeee', accent: '#ff5500' }, saved).bgCanvas, '#222222');
});

test('settings parser clamps font sizes/line heights and validates custom font names', () => {
  const parsed = parseSettings({
    baseFontSize: 99,
    lineHeight: 0.5,
    lineWidthMode: 'full',
    uiFontFamily: 'custom',
    uiCustomFont: 'Space Grotesk',
    editorFontFamily: 'serif',
  });
  assert.equal(parsed.baseFontSize, 22);
  assert.equal(parsed.lineHeight, 1.2);
  assert.equal(parsed.lineWidthMode, 'full');
  assert.equal(sanitizeFontName('bad<script>'), '');
  assert.equal(sanitizeFontName('Fira Code'), 'Fira Code');
  assert.match(buildGoogleFontUrl('Fira Code') ?? '', /Fira\+Code/);
  assert.match(resolveFontCss('custom', 'Fira Code'), /"Fira Code"/);
  assert.match(resolveFontCss('serif', ''), /Lora/);
});

test('buildZipArchive emits valid PK ZIP signature, CRC-32, and folder entries', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const seed = createSeedVault();
  const seedEntries = buildNotesZipEntries(seed.notes, seed.folders);
  assert.equal(seedEntries.some((e) => e.path === 'Welcome.md'), true);

  const folders = [{ id: 'f-journal', name: 'Journal', parentId: null, createdAt: 1 }];
  const notes = [
    ...seed.notes,
    {
      id: 'n-daily',
      title: 'Daily Notes',
      content: '# Daily Notes',
      folderId: 'f-journal',
      createdAt: 1,
      updatedAt: 2,
    },
  ];
  const entries = buildNotesZipEntries(notes, folders);
  assert.equal(entries.some((e) => e.path === 'Journal/Daily Notes.md'), true);
  assert.equal(entries.some((e) => e.path === 'Welcome.md'), true);

  const zip = buildZipArchive(entries);
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50); // Local file header signature
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50); // EOCD signature
  assert.equal(view.getUint16(zip.length - 12, true), entries.length);
});
