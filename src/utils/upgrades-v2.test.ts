import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSplitDropZone, clampSplitRatioForDirection } from './splitPane';
import { computeScrollDuration, easeInOutCubic } from './smoothScroll';
import { pickDominantColorFromPixels } from './colorExtract';
import { buildHighlightedMarkdownHtml, SYNTAX_PALETTE_PRESETS } from './markdownHighlight';
import { buildHolidayMapForYear } from './holidays';
import { parseSettings, DEFAULT_SETTINGS } from './settings';

test('detectSplitDropZone detects all four 25% edges and center', () => {
  assert.equal(detectSplitDropZone(0.1, 0.5), 'left');
  assert.equal(detectSplitDropZone(0.9, 0.5), 'right');
  assert.equal(detectSplitDropZone(0.5, 0.1), 'top');
  assert.equal(detectSplitDropZone(0.5, 0.9), 'bottom');
  assert.equal(detectSplitDropZone(0.5, 0.5), 'center');
  // Corners pick closest edge
  assert.equal(detectSplitDropZone(0.05, 0.2), 'left');
  assert.equal(detectSplitDropZone(0.2, 0.05), 'top');
});

test('clampSplitRatioForDirection respects horizontal 300px and vertical 220px minimums', () => {
  assert.equal(clampSplitRatioForDirection(0.05, 1000, 'horizontal'), 0.3);
  assert.equal(clampSplitRatioForDirection(0.95, 1000, 'horizontal'), 0.7);
  assert.equal(clampSplitRatioForDirection(0.05, 800, 'vertical'), 0.275);
  assert.equal(clampSplitRatioForDirection(0.95, 800, 'vertical'), 0.725);
  assert.equal(clampSplitRatioForDirection(0.2, 500, 'horizontal'), 0.5);
});

test('computeScrollDuration scales smoothly between 350ms and 1200ms', () => {
  assert.equal(computeScrollDuration(100), 350);
  assert.equal(computeScrollDuration(1000), 450);
  assert.equal(computeScrollDuration(2000), 900);
  assert.equal(computeScrollDuration(5000), 1200);
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
});

test('pickDominantColorFromPixels prefers rich saturated color over black/gray', () => {
  // 20 dark/gray pixels + 8 vivid teal pixels
  const pixels: number[] = [];
  for (let i = 0; i < 20; i++) pixels.push(15, 15, 15, 255);
  for (let i = 0; i < 10; i++) pixels.push(120, 120, 124, 255);
  for (let i = 0; i < 8; i++) pixels.push(14, 165, 233, 255);
  const picked = pickDominantColorFromPixels(pixels);
  assert.equal(picked, '#0ea5e9');
});

test('buildHighlightedMarkdownHtml highlights headings, emphasis, links, tags, lists, and code', () => {
  const sample = [
    '# Title',
    '- **bold** *italic* ~~gone~~ `code`',
    'See [[Project Ideas]] and [Site](https://example.com) #journal',
    '> quoted line',
  ].join('\n');

  const html = buildHighlightedMarkdownHtml(sample, {
    syntaxEnabled: true,
    customDictionary: new Set(),
    showSpellcheck: false,
  });

  assert.match(html, /class="md-syn-h-marker">#<\/span>/);
  assert.match(html, /class="md-syn-h-text">Title<\/span>/);
  assert.match(html, /class="md-syn-bold">bold<\/span>/);
  assert.match(html, /class="md-syn-italic">italic<\/span>/);
  assert.match(html, /class="md-syn-strike">gone<\/span>/);
  assert.match(html, /class="md-syn-code">`code`<\/span>/);
  assert.match(html, /class="md-syn-link">\[\[Project Ideas\]\]<\/span>/);
  assert.match(html, /class="md-syn-link">\[Site\]\(https:\/\/example\.com\)<\/span>/);
  assert.match(html, /class="md-syn-tag">#journal<\/span>/);
  assert.match(html, /class="md-syn-list">- <\/span>/);
  assert.match(html, /class="md-syn-list">&gt; <\/span>/);
});

test('buildHighlightedMarkdownHtml escapes raw HTML cleanly', () => {
  const html = buildHighlightedMarkdownHtml('<script>alert(1)</script>', {
    syntaxEnabled: true,
    customDictionary: new Set(),
    showSpellcheck: false,
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('holidays distinguish official public days off from observances', () => {
  const map = buildHolidayMapForYear(2026, 'both');
  const khNewYear = map.get('2026-04-14');
  assert.ok(khNewYear && khNewYear.some((h) => h.type === 'public'));

  const worldHealthDay = map.get('2026-04-07');
  assert.ok(worldHealthDay && worldHealthDay.every((h) => h.type === 'observance'));

  const earthDay = map.get('2026-04-22');
  assert.ok(earthDay && earthDay.every((h) => h.type === 'observance'));
});

test('parseSettings preserves syntax highlight defaults and validates presets', () => {
  const parsed = parseSettings({});
  assert.equal(parsed.syntaxHighlightEnabled, DEFAULT_SETTINGS.syntaxHighlightEnabled);
  assert.equal(parsed.syntaxPaletteId, 'monochrome-subtle');
  assert.equal(SYNTAX_PALETTE_PRESETS.length, 5);

  const custom = parseSettings({
    syntaxHighlightEnabled: false,
    syntaxPaletteId: 'nord',
  });
  assert.equal(custom.syntaxHighlightEnabled, false);
  assert.equal(custom.syntaxPaletteId, 'nord');
});
