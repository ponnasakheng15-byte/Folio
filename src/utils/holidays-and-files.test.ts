import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clampSidebarWidth } from './boards';
import {
  classifyFileKind,
  formatFileSize,
  getFileBadgeLabel,
  getFileExtension,
  isSupportedImportFile,
  isTextNoteExtension,
} from './fileStore';
import { buildHolidayMapForYear, loadHolidayMode } from './holidays';
import { DEFAULT_SETTINGS, resolveFontCss } from './settings';

describe('Cambodia (KH) & Global Holiday Engine', () => {
  it('defaults to kh mode when localStorage is unavailable', () => {
    assert.equal(loadHolidayMode(), 'kh');
  });

  it('returns verified 2026 Cambodia fixed and Khmer lunar holidays', () => {
    const map = buildHolidayMapForYear(2026, 'kh');
    const khmerNewYear = map.get('2026-04-14') ?? [];
    assert.ok(
      khmerNewYear.some((h) => h.source === 'kh' && /Khmer New Year/i.test(h.name)),
      'Expected Khmer New Year on 2026-04-14'
    );
    const pchumBen = map.get('2026-10-10') ?? [];
    assert.ok(
      pchumBen.some((h) => h.source === 'kh' && /Pchum Ben/i.test(h.name)),
      'Expected Pchum Ben on 2026-10-10'
    );
    const waterFestival = map.get('2026-11-23') ?? [];
    assert.ok(
      waterFestival.some((h) => h.source === 'kh' && /Water Festival/i.test(h.name)),
      'Expected Water Festival on 2026-11-23'
    );
    const peaceDay = map.get('2026-12-29') ?? [];
    assert.ok(
      peaceDay.some((h) => h.source === 'kh' && /Peace Day/i.test(h.name)),
      'Expected Peace Day on 2026-12-29'
    );
  });

  it('returns global observances in global mode', () => {
    const map = buildHolidayMapForYear(2026, 'global');
    assert.ok((map.get('2026-12-25') ?? []).some((h) => h.source === 'global' && /Christmas/i.test(h.name)));
    assert.ok((map.get('2026-04-22') ?? []).some((h) => h.source === 'global' && /Earth Day/i.test(h.name)));
    assert.equal(map.get('2026-04-14'), undefined);
  });

  it('merges Cambodia + Global without duplicating overlapping dates', () => {
    const map = buildHolidayMapForYear(2026, 'both');
    const jan1 = map.get('2026-01-01') ?? [];
    assert.equal(jan1.length, 1, 'Expected Jan 1 to be deduplicated');
    assert.equal(jan1[0].source, 'kh', 'KH holiday should take precedence on overlapping dates');

    const mar8 = map.get('2026-03-08') ?? [];
    assert.equal(mar8.length, 1, 'Expected Mar 8 to be deduplicated');

    const may1 = map.get('2026-05-01') ?? [];
    assert.ok(
      may1.filter((h) => /Labour Day|Labor Day/i.test(h.name)).length === 1,
      'Expected May 1 Labour Day to be deduplicated'
    );
    // Visak Bochea also falls on 2026-05-01 in Cambodia
    assert.ok(may1.some((h) => /Visak Bochea/i.test(h.name)));
  });

  it('returns an empty map when mode is off', () => {
    const map = buildHolidayMapForYear(2026, 'off');
    assert.equal(map.size, 0);
  });
});

describe('Document File Store Helpers', () => {
  it('parses extensions and classifies supported document kinds', () => {
    assert.equal(getFileExtension('Quarterly Report.PDF'), 'pdf');
    assert.equal(getFileExtension('notes-without-ext'), '');
    assert.equal(classifyFileKind('pdf'), 'pdf');
    assert.equal(classifyFileKind('docx'), 'docx');
    assert.equal(classifyFileKind('xlsx'), 'xlsx');
    assert.equal(classifyFileKind('csv'), 'xlsx');
    assert.equal(classifyFileKind('gif'), 'image');
    assert.equal(classifyFileKind('pptx'), 'pptx');
    assert.equal(isTextNoteExtension('md'), true);
    assert.equal(isTextNoteExtension('txt'), false);
    assert.equal(isTextNoteExtension('pdf'), false);
    assert.equal(isSupportedImportFile('roadmap.pdf'), true);
    assert.equal(isSupportedImportFile('malware.exe'), false);
    assert.equal(getFileBadgeLabel('xlsx'), 'XLSX');
    assert.equal(getFileBadgeLabel('jpeg'), 'JPG');
    assert.equal(formatFileSize(512), '512 B');
    assert.equal(formatFileSize(2048), '2.0 KB');
    assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
  });
});

describe('Typography & Sidebar Responsive Bounds', () => {
  it('defaults app UI and editor font to Typiqal Mono stack', () => {
    assert.equal(DEFAULT_SETTINGS.uiFontFamily, 'mono');
    assert.equal(DEFAULT_SETTINGS.editorFontFamily, 'mono');
    assert.match(resolveFontCss('mono', ''), /Typiqal Mono/);
    assert.match(resolveFontCss('mono', ''), /Space Mono/);
  });

  it('enforces minimum left sidebar width of 220px', () => {
    assert.equal(clampSidebarWidth(150), 220);
    assert.equal(clampSidebarWidth(220), 220);
    assert.equal(clampSidebarWidth(280), 280);
  });
});
