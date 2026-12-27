import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Folder } from '../types/vault';
import {
  canMoveFolder,
  flattenFolderTree,
  getFolderBreadcrumbs,
  getFolderChildren,
  getFolderDepth,
  getFolderPathLabel,
  getSubtreeFolderIds,
  isFolderDescendant,
} from './folderTree';
import { extractReadableStringsFromBinary, parseRtfToHtml } from './rtfParser';
import {
  buildZipTree,
  detectHighlightLanguage,
  naturalSortSlidePaths,
  prettyPrintCode,
  resolveZipRelativePath,
} from './documentParsers';
import { buildHighlightedMarkdownHtml, SYNTAX_PALETTE_PRESETS } from './markdownHighlight';
import { classifyFileKind, isSupportedImportFile } from './fileStore';

const SAMPLE_FOLDERS: Folder[] = [
  { id: 'f1', name: 'WESTERN', parentId: null, createdAt: 1 },
  { id: 'f2', name: 'slides', parentId: 'f1', createdAt: 2 },
  { id: 'f3', name: 'Week 1', parentId: 'f2', createdAt: 3 },
  { id: 'f4', name: 'Personal', parentId: null, createdAt: 4 },
];

describe('Nested Folder Tree Helpers', () => {
  it('computes children, depth, breadcrumbs, and path labels', () => {
    assert.deepEqual(
      getFolderChildren(SAMPLE_FOLDERS, null).map((f) => f.name),
      ['Personal', 'WESTERN']
    );
    assert.deepEqual(
      getFolderChildren(SAMPLE_FOLDERS, 'f1').map((f) => f.name),
      ['slides']
    );
    assert.equal(getFolderDepth(SAMPLE_FOLDERS, 'f1'), 0);
    assert.equal(getFolderDepth(SAMPLE_FOLDERS, 'f2'), 1);
    assert.equal(getFolderDepth(SAMPLE_FOLDERS, 'f3'), 2);
    assert.deepEqual(
      getFolderBreadcrumbs(SAMPLE_FOLDERS, 'f3').map((f) => f.name),
      ['WESTERN', 'slides', 'Week 1']
    );
    assert.equal(getFolderPathLabel(SAMPLE_FOLDERS, 'f3'), 'WESTERN / slides / Week 1');
    assert.equal(getFolderPathLabel(SAMPLE_FOLDERS, null), 'No Folder');
  });

  it('prevents circular references when nesting folders', () => {
    assert.equal(isFolderDescendant(SAMPLE_FOLDERS, 'f3', 'f1'), true);
    assert.equal(isFolderDescendant(SAMPLE_FOLDERS, 'f1', 'f3'), false);
    assert.equal(canMoveFolder(SAMPLE_FOLDERS, 'f1', 'f1'), false);
    assert.equal(canMoveFolder(SAMPLE_FOLDERS, 'f1', 'f2'), false);
    assert.equal(canMoveFolder(SAMPLE_FOLDERS, 'f1', 'f3'), false);
    assert.equal(canMoveFolder(SAMPLE_FOLDERS, 'f4', 'f2'), true);
    assert.equal(canMoveFolder(SAMPLE_FOLDERS, 'f3', null), true);
    const sub = getSubtreeFolderIds(SAMPLE_FOLDERS, 'f1');
    assert.deepEqual([...sub].sort(), ['f1', 'f2', 'f3']);
  });

  it('flattens folder tree in depth-first hierarchical order', () => {
    const flat = flattenFolderTree(SAMPLE_FOLDERS);
    assert.deepEqual(
      flat.map((n) => `${n.depth}:${n.pathLabel}`),
      [
        '0:Personal',
        '0:WESTERN',
        '1:WESTERN / slides',
        '2:WESTERN / slides / Week 1',
      ]
    );
  });
});

describe('RTF & Legacy Binary Parsers', () => {
  it('converts RTF groups and formatting to HTML paragraphs', () => {
    const rtf =
      '{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}Hello \\b bold\\b0  and \\i italic\\i0  \\ul under\\ulnone \\par Second line}';
    const html = parseRtfToHtml(rtf);
    assert.match(html, /<strong>bold<\/strong>/);
    assert.match(html, /<em>italic<\/em>/);
    assert.match(html, /<u>under<\/u>/);
    assert.match(html, /Second line/);
    assert.equal(html.includes('Arial'), false);
  });

  it('extracts readable prose strings from binary bytes while skipping metadata noise', () => {
    const sample = new TextEncoder().encode('WordDocument\0\0Quarterly Report Summary\0\0Slide 1: Agenda Overview');
    const strings = extractReadableStringsFromBinary(sample);
    assert.ok(strings.includes('Quarterly Report Summary'));
    assert.ok(strings.includes('Slide 1: Agenda Overview'));
    assert.equal(strings.includes('WordDocument'), false);
  });
});

describe('Universal Viewer Helpers & File Classification', () => {
  it('detects languages, pretty-prints JSON/XML, and builds ZIP trees', () => {
    assert.equal(detectHighlightLanguage('tsx'), 'typescript');
    assert.equal(detectHighlightLanguage('py'), 'python');
    assert.equal(prettyPrintCode('{"a":1,"b":[2,3]}', 'json'), '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
    assert.equal(prettyPrintCode('<root><item>hi</item></root>', 'xml'), '<root>\n  <item>hi</item>\n</root>');
    assert.deepEqual(
      naturalSortSlidePaths(['ppt/slides/slide10.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide1.xml']),
      ['ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide10.xml']
    );
    assert.equal(resolveZipRelativePath('OEBPS/text/ch1.xhtml', '../images/pic.png'), 'OEBPS/images/pic.png');

    const tree = buildZipTree([
      { path: 'src/index.ts', isDir: false, size: 120 },
      { path: 'README.md', isDir: false, size: 42 },
    ]);
    assert.equal(tree[0].name, 'src');
    assert.equal(tree[0].isDir, true);
    assert.equal(tree[0].children[0].name, 'index.ts');
    assert.equal(tree[1].name, 'README.md');
  });

  it('classifies all universal viewer file kinds accurately', () => {
    assert.equal(classifyFileKind('pptx'), 'pptx');
    assert.equal(classifyFileKind('odp'), 'pptx');
    assert.equal(classifyFileKind('docx'), 'docx');
    assert.equal(classifyFileKind('rtf'), 'docx');
    assert.equal(classifyFileKind('odt'), 'docx');
    assert.equal(classifyFileKind('xlsx'), 'xlsx');
    assert.equal(classifyFileKind('tsv'), 'xlsx');
    assert.equal(classifyFileKind('ods'), 'xlsx');
    assert.equal(classifyFileKind('epub'), 'epub');
    assert.equal(classifyFileKind('ts'), 'code');
    assert.equal(classifyFileKind('json'), 'code');
    assert.equal(classifyFileKind('svg'), 'image');
    assert.equal(classifyFileKind('mp3'), 'audio');
    assert.equal(classifyFileKind('mp4'), 'video');
    assert.equal(classifyFileKind('zip'), 'archive');
    assert.equal(isSupportedImportFile('slides.odp'), true);
    assert.equal(isSupportedImportFile('book.epub'), true);
    assert.equal(isSupportedImportFile('archive.zip'), true);
  });
});

describe('Markdown Syntax Highlighting: Underline, Strikethrough & Highlight', () => {
  it('defines underline, strikethrough, and highlight on every preset', () => {
    for (const preset of SYNTAX_PALETTE_PRESETS) {
      assert.ok(preset.dark.underline);
      assert.ok(preset.dark.strikethrough);
      assert.ok(preset.dark.highlight);
      assert.ok(preset.light.underline);
      assert.ok(preset.light.strikethrough);
      assert.ok(preset.light.highlight);
    }
  });

  it('highlights <u>, ++, ~~, and == markers distinctly with styled inner spans', () => {
    const html = buildHighlightedMarkdownHtml(
      '<u>under</u> ++also++ ~~gone~~ ==glow==',
      { syntaxEnabled: true, customDictionary: new Set(), showSpellcheck: false }
    );
    assert.match(html, /class="md-syn-u-marker">&lt;u&gt;<\/span>/);
    assert.match(html, /class="md-syn-underline">under<\/span>/);
    assert.match(html, /class="md-syn-u-marker">&lt;\/u&gt;<\/span>/);
    assert.match(html, /class="md-syn-u-marker">\+\+<\/span>/);
    assert.match(html, /class="md-syn-underline">also<\/span>/);
    assert.match(html, /class="md-syn-strike-marker">~~<\/span>/);
    assert.match(html, /class="md-syn-strike">gone<\/span>/);
    assert.match(html, /class="md-syn-hl-marker">==<\/span>/);
    assert.match(html, /class="md-syn-highlight">glow<\/span>/);
  });
});
