import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MULTI_PAGE_VIEW_MODE,
  getInitialDocumentViewMode,
  isMultiPageFileExtension,
  MULTI_PAGE_EXTENSIONS,
  splitHtmlIntoLogicalPages,
} from './viewerState';
import { markdownToRichHtml, richHtmlToMarkdown } from './richMarkdown';
import { expandCompactHtml, formatCodeWithPrettier } from './codeHighlight';
import { insertMarkdownLink, normalizeUrlIfValid } from './formatting';

test('viewerState defaults all multi-page extensions to "all" view mode', () => {
  assert.equal(DEFAULT_MULTI_PAGE_VIEW_MODE, 'all');
  const expected = ['pptx', 'ppt', 'odp', 'key', 'pdf', 'docx', 'doc', 'odt'];
  for (const ext of expected) {
    assert.equal(MULTI_PAGE_EXTENSIONS.has(ext), true, `Expected ${ext} in MULTI_PAGE_EXTENSIONS`);
    assert.equal(isMultiPageFileExtension(ext), true);
    assert.equal(isMultiPageFileExtension(`.${ext.toUpperCase()}`), true);
    assert.equal(getInitialDocumentViewMode(1, isMultiPageFileExtension(ext)), 'all');
    assert.equal(getInitialDocumentViewMode(5, isMultiPageFileExtension(ext)), 'all');
  }

  assert.equal(isMultiPageFileExtension('png'), false);
  assert.equal(isMultiPageFileExtension('txt'), false);
  assert.equal(getInitialDocumentViewMode(1, false), 'single');
  assert.equal(getInitialDocumentViewMode(3, false), 'all');
});

test('splitHtmlIntoLogicalPages splits document HTML cleanly', () => {
  const blocks = Array.from({ length: 12 }, (_, i) => `<p>Paragraph ${i + 1}</p>`).join('');
  const pages = splitHtmlIntoLogicalPages(blocks, 5);
  assert.equal(pages.length, 3);
  assert.ok(pages[0].includes('Paragraph 1'));
  assert.ok(pages[1].includes('Paragraph 6'));
  assert.ok(pages[2].includes('Paragraph 11'));

  assert.deepEqual(splitHtmlIntoLogicalPages('', 5), ['<p>(Empty document)</p>']);
});

test('markdownToRichHtml renders zero raw Markdown markers for common syntax', () => {
  const md = [
    '# Heading Title',
    '',
    'This has **bold**, *italic*, <u>underline</u>, ~~strike~~, ==highlight==, and `code`.',
    '',
    '- [x] Done task',
    '- [ ] Open task',
    '',
    '> Quote line',
    '',
    'See [[Linked Note]] and [[Target|Alias]] with #mytag and [Folio](https://example.com).',
  ].join('\n');

  const html = markdownToRichHtml(md, new Set(['linked note']));
  assert.ok(html.includes('<h1>Heading Title</h1>'));
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('<em>italic</em>'));
  assert.ok(html.includes('<u>underline</u>'));
  assert.ok(html.includes('<del>strike</del>'));
  assert.ok(html.includes('<mark data-md-highlight="true">highlight</mark>'));
  assert.ok(html.includes('<code>code</code>'));
  assert.ok(html.includes('data-task="true"'));
  assert.ok(html.includes('checked="checked"'));
  assert.ok(html.includes('<blockquote><p>Quote line</p></blockquote>'));
  assert.ok(html.includes('data-wikilink="Linked Note"'));
  assert.ok(html.includes('data-wikilink="Target" data-alias="Alias"'));
  assert.ok(html.includes('data-tag="mytag"'));
  assert.ok(html.includes('<a href="https://example.com"'));

  // No raw markdown symbols leaked into rendered text
  assert.equal(html.includes('**'), false);
  assert.equal(html.includes('~~'), false);
  assert.equal(html.includes('=='), false);
  assert.equal(html.includes('[['), false);
});

test('richHtmlToMarkdown round-trips headings, inline formatting, colors, lists, tasks, code, tables, and links', () => {
  const md = [
    '# Project Plan',
    '',
    'Mix **bold**, *italic*, <u>under</u>, ~~old~~, ==key==, <span style="color:#f43f5e">red</span>, <mark style="background-color:#fde047">glow</mark>, and `npm test`.',
    '',
    '- First bullet',
    '- Second bullet',
    '',
    '1. Step one',
    '2. Step two',
    '',
    '- [x] Completed',
    '- [ ] Pending',
    '',
    '> Remember to test',
    '',
    '```js',
    'const total = 42;',
    '```',
    '',
    '| Name | Role |',
    '| --- | --- |',
    '| Alice | Eng |',
    '',
    '---',
    '',
    'Visit [[Welcome]] or [[Guide|Docs]] with #notes and [Web](https://example.com).',
  ].join('\n');

  const html = markdownToRichHtml(md, new Set(['welcome']));
  const roundTripped = richHtmlToMarkdown(html);
  assert.equal(roundTripped, md);
});

test('richHtmlToMarkdown handles Chrome contentEditable div/br and sanitizes unsafe URLs', () => {
  const dirty =
    '<div>Hello <b>world</b></div><div><br></div><div><a href="javascript:alert(1)">Bad</a> and <script>evil()</script></div>';
  const md = richHtmlToMarkdown(dirty);
  assert.ok(md.includes('Hello **world**'));
  assert.equal(md.includes('javascript:'), false);
});

test('expandCompactHtml and formatCodeWithPrettier expand nested HTML onto indented lines', async () => {
  const compact =
    '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Hello Folio</title></head><body><main class="card"><h1>Ready to write</h1><p>Click Format or Copy above.</p></main></body></html>';
  const expanded = expandCompactHtml(compact, 2);
  assert.ok(expanded.includes('\n  <head>\n    <meta charset="UTF-8">\n    <title>Hello Folio</title>\n  </head>'));
  assert.ok(expanded.includes('\n    <main class="card">\n      <h1>Ready to write</h1>'));

  const res = await formatCodeWithPrettier(compact, 'html');
  assert.equal(res.ok, true);
  const lines = res.formatted.split('\n');
  assert.ok(lines.length >= 10, `Expected multi-line formatted HTML, got ${lines.length} lines`);
  assert.ok(res.formatted.includes('  <head>'));
  assert.ok(res.formatted.includes('    <meta'));
  assert.ok(res.formatted.includes('      <h1>Ready to write</h1>'));
});

test('richHtmlToMarkdown strips rich code block header bar text when serializing to Markdown', () => {
  const html =
    '<div data-rich-code-block="true" data-code-lang="html"><div data-rich-code-header="true" contenteditable="false"><span>html</span><button>Format</button><button>Copy</button></div><pre data-code-lang="html"><code>&lt;h1&gt;Hi&lt;/h1&gt;</code></pre></div>';
  const md = richHtmlToMarkdown(html);
  assert.equal(md, '```html\n<h1>Hi</h1>\n```');
  assert.equal(md.includes('Format'), false);
  assert.equal(md.includes('Copy'), false);
});

test('highlight and custom text color preserve both styles in either nesting order without forced inline color', () => {
  const colorInsideHighlight =
    '<mark style="background-color:#fde047"><span style="color:#f43f5e">Hello</span></mark>';
  const html1 = markdownToRichHtml(colorInsideHighlight);
  assert.equal(html1.includes('#111827'), false);
  assert.ok(html1.includes('data-md-bg="#fde047"'));
  assert.ok(html1.includes('data-md-color="#f43f5e"'));
  assert.equal(richHtmlToMarkdown(html1), colorInsideHighlight);

  const highlightInsideColor =
    '<span style="color:#3b82f6"><mark style="background-color:#fef08a">World</mark></span>';
  const html2 = markdownToRichHtml(highlightInsideColor);
  assert.equal(html2.includes('#111827'), false);
  assert.ok(html2.includes('data-md-color="#3b82f6"'));
  assert.ok(html2.includes('data-md-bg="#fef08a"'));
  assert.equal(richHtmlToMarkdown(html2), highlightInsideColor);
});

test('normalizeUrlIfValid and insertMarkdownLink handle highlighted URLs, plain words, and empty selections', () => {
  assert.equal(normalizeUrlIfValid('https://folio.app'), 'https://folio.app');
  assert.equal(normalizeUrlIfValid('http://example.com/a'), 'http://example.com/a');
  assert.equal(normalizeUrlIfValid('www.example.com'), 'https://www.example.com');
  assert.equal(normalizeUrlIfValid('just words'), null);

  const httpsRes = insertMarkdownLink('See https://example.com now', 4, 23);
  assert.equal(httpsRes.content, 'See [https://example.com](https://example.com) now');

  const wwwRes = insertMarkdownLink('Go to www.example.com', 6, 21);
  assert.equal(wwwRes.content, 'Go to [www.example.com](https://www.example.com)');

  const textRes = insertMarkdownLink('Click here please', 6, 10);
  assert.equal(textRes.content, 'Click [here](https://example.com) please');
  assert.equal(textRes.content.slice(textRes.selectionStart, textRes.selectionEnd), 'https://example.com');

  const emptyRes = insertMarkdownLink('Hello ', 6, 6);
  assert.equal(emptyRes.content, 'Hello [link text](https://example.com)');
});

