import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseInline } from './markdown';
import { detectActiveFormats, toggleUnderlineFormat } from './formatting';
import { highlightCode } from './codeHighlight';
import {
  findSpellingIssues,
  getAutoCorrectReplacement,
  registerHunspellDictionary,
} from './spellcheck';
import { getNotePreviewLabel, hexToRgba } from './calendar';
import { clampSidebarWidth, clampSplitRatio, createBoard } from './boards';
import { parseSettings } from './settings';

registerHunspellDictionary(
  fs.readFileSync(path.resolve('node_modules/dictionary-en/index.aff'), 'utf8'),
  fs.readFileSync(path.resolve('node_modules/dictionary-en/index.dic'), 'utf8')
);

test('underline parsing and formatting toggle safely', () => {
  const tokens = parseInline('This is <u>important</u> text.');
  assert.equal(tokens.some((t) => t.type === 'underline'), true);

  const wrapped = toggleUnderlineFormat('hello world', 6, 11);
  assert.equal(wrapped.content, 'hello <u>world</u>');
  const active = detectActiveFormats(wrapped.content, wrapped.selectionStart, wrapped.selectionEnd);
  assert.equal(active.underline, true);

  const unwrapped = toggleUnderlineFormat(
    wrapped.content,
    wrapped.selectionStart,
    wrapped.selectionEnd
  );
  assert.equal(unwrapped.content, 'hello world');
});

test('highlightCode auto-detects HTML, JSON, and JavaScript without language hints', () => {
  const html = highlightCode('<!DOCTYPE html><html><body><h1>Hi</h1></body></html>');
  assert.equal(html.language, 'html');
  assert.equal(html.autoDetected, true);
  assert.ok(html.html.includes('hljs-'));

  const json = highlightCode('{"name": "Folio", "ok": true}');
  assert.equal(json.language, 'json');

  const js = highlightCode('const total = items.reduce((a, b) => a + b, 0);');
  assert.equal(js.language, 'javascript');
});

test('spellchecker ignores code blocks, inline code, URLs, tags, and wiki-links', () => {
  const md = [
    'Please recieve this note.',
    'Inline `recieve` is fine.',
    'Link [[recieve]] and #recieve and https://recieve.example.com/teh',
    '```js',
    'const teh = "recieve";',
    '```',
  ].join('\n');

  const issues = findSpellingIssues(md);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].word, 'recieve');
  assert.equal(issues[0].suggestions[0], 'receive');

  assert.equal(getAutoCorrectReplacement('teh'), 'the');
  assert.equal(getAutoCorrectReplacement('Teh'), 'The');
  assert.equal(getAutoCorrectReplacement('recieve', ['recieve']), null);
});

test('calendar preview label falls back to first line for untitled notes', () => {
  const note = {
    id: 'n1',
    title: 'Untitled 1',
    content: '# Quarterly Roadmap\nSome details',
    folderId: null,
    createdAt: 1,
    updatedAt: 2,
  };
  assert.equal(getNotePreviewLabel(note), 'Quarterly Roadmap');

  const dated = {
    id: 'n2',
    title: '2026-12-25',
    content: 'Ship the holiday release',
    folderId: null,
    dateKey: '2026-12-25',
    createdAt: 1,
    updatedAt: 2,
  };
  assert.equal(getNotePreviewLabel(dated), 'Ship the holiday release');
  assert.equal(hexToRgba('#3b82f6', 0.2), 'rgba(59, 130, 246, 0.2)');
});

test('layout clamps and board creation enforce readable bounds', () => {
  assert.equal(clampSidebarWidth(120), 220);
  assert.equal(clampSidebarWidth(600), 420);
  assert.equal(clampSidebarWidth(280), 280);

  const ratio = clampSplitRatio(0.05, 1000, 320);
  assert.ok(ratio >= 0.319 && ratio <= 0.321);

  const board = createBoard('Sprint Plan', 'folder-1');
  assert.equal(board.title, 'Sprint Plan');
  assert.equal(board.folderId, 'folder-1');
  assert.equal(board.viewport.zoom, 1);
});

test('parseSettings preserves autoFormatCode, spellcheckMode, and customDictionary', () => {
  const parsed = parseSettings({
    autoFormatCode: true,
    spellcheckMode: 'autocorrect',
    customDictionary: ['Folio', 'folio', '  Supabase '],
  });
  assert.equal(parsed.autoFormatCode, true);
  assert.equal(parsed.spellcheckMode, 'autocorrect');
  assert.deepEqual(parsed.customDictionary, ['folio', 'supabase']);
});
