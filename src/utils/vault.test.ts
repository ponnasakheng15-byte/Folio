import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countWords,
  extractTags,
  extractWikiLinks,
  parseInline,
  parseMarkdownBlocks,
  toggleTaskCheckboxLine,
} from './markdown';
import {
  applyWikiAutocomplete,
  computeBacklinks,
  computeOutgoingLinks,
  computeTagIndex,
  filterNotes,
  generateUniqueTitle,
  getWikiAutocompleteAtCursor,
  renameWikiLinksInContent,
} from './vault';
import { buildGraphData, stepForceLayout } from './graph';
import { createSeedVault } from '../data/seed';

test('extractWikiLinks parses plain and aliased links while ignoring code', () => {
  const md = [
    'Read [[Daily Notes]] and [[Knowledge Graph|Graph]].',
    'Inline `[[Not A Link]]` should be ignored.',
    '```js',
    'const x = "[[Also Not A Link]]";',
    '```',
  ].join('\n');

  const links = extractWikiLinks(md);
  assert.equal(links.length, 2);
  assert.deepEqual(links[0].target, 'Daily Notes');
  assert.deepEqual(links[0].alias, 'Daily Notes');
  assert.deepEqual(links[1].target, 'Knowledge Graph');
  assert.deepEqual(links[1].alias, 'Graph');
});

test('extractTags ignores markdown headings and code blocks', () => {
  const md = [
    '# Heading NotATag',
    'This is #alpha and #beta/sub.',
    'Inline `#ignored` and code block:',
    '```',
    '#fenceignored',
    '```',
  ].join('\n');

  const tags = extractTags(md);
  assert.deepEqual(tags, ['alpha', 'beta/sub']);
});

test('parseMarkdownBlocks handles headings, tasks, tables, code, and quotes', () => {
  const md = [
    '# Title',
    '',
    '> Quote line',
    '',
    '- [x] Done item',
    '- [ ] Open item',
    '',
    '| Key | Value |',
    '| --- | --- |',
    '| A | 1 |',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'blockquote');
  assert.equal(blocks[2].type, 'list');
  if (blocks[2].type === 'list') {
    assert.equal(blocks[2].items[0].checked, true);
    assert.equal(blocks[2].items[1].checked, false);
  }
  assert.equal(blocks[3].type, 'table');
});

test('toggleTaskCheckboxLine toggles unchecked and checked task lines', () => {
  const md = '- [ ] Write tests\n- [x] Ship app';
  assert.equal(toggleTaskCheckboxLine(md, 0), '- [x] Write tests\n- [x] Ship app');
  assert.equal(toggleTaskCheckboxLine(md, 1), '- [ ] Write tests\n- [ ] Ship app');
});

test('parseInline detects safe links and rejects javascript URLs', () => {
  const tokens = parseInline('[Safe](https://example.com) and [Bad](javascript:alert(1))');
  assert.equal(tokens.some((t) => t.type === 'link' && t.label === 'Safe'), true);
  assert.equal(tokens.some((t) => t.type === 'link' && t.label === 'Bad'), false);
});

function createTestFixture() {
  return {
    folders: [
      { id: 'f-journal', name: 'Journal', parentId: null, createdAt: 1 },
      { id: 'f-projects', name: 'Projects', parentId: null, createdAt: 2 },
    ],
    notes: [
      {
        id: 'note-welcome',
        title: 'Welcome',
        folderId: null,
        createdAt: 1,
        updatedAt: 10,
        content: 'Links to [[Daily Notes]], [[Project Ideas]], and [[Reading List]]. #pkm',
      },
      {
        id: 'note-daily',
        title: 'Daily Notes',
        folderId: 'f-journal',
        createdAt: 2,
        updatedAt: 20,
        content: 'Checking backlinks today. See [[Project Ideas]]. #journal',
      },
      {
        id: 'note-projects',
        title: 'Project Ideas',
        folderId: 'f-projects',
        createdAt: 3,
        updatedAt: 30,
        content: 'Linked to [[Daily Notes]] and [[Welcome]]. #pkm',
      },
      {
        id: 'note-graph',
        title: 'Knowledge Graph',
        folderId: null,
        createdAt: 4,
        updatedAt: 40,
        content: 'Visualizes [[Welcome]]. #pkm',
      },
    ],
  };
}

test('seed vault starts clean with zero folders and a single Welcome note', () => {
  const vault = createSeedVault();
  assert.equal(vault.folders.length, 0);
  assert.equal(vault.notes.length, 1);
  assert.equal(vault.notes[0].title, 'Welcome');
  assert.equal(vault.activeNoteId, 'note-welcome');
  assert.deepEqual(vault.dateColors, {});
});

test('backlinks, outgoing links, and tag index compute accurately', () => {
  const vault = createTestFixture();
  const daily = vault.notes.find((n) => n.title === 'Daily Notes')!;
  const backlinks = computeBacklinks(vault.notes, vault.folders, daily);
  assert.equal(backlinks.some((b) => b.sourceTitle === 'Welcome'), true);
  assert.equal(backlinks.some((b) => b.sourceTitle === 'Project Ideas'), true);

  const welcome = vault.notes.find((n) => n.title === 'Welcome')!;
  const outgoing = computeOutgoingLinks(vault.notes, welcome);
  const readingList = outgoing.find((o) => o.targetTitle === 'Reading List');
  assert.ok(readingList);
  assert.equal(readingList.exists, false);

  const tagIndex = computeTagIndex(vault.notes);
  assert.equal(tagIndex.some((t) => t.tag === 'pkm'), true);
});

test('wiki-link autocomplete detects trigger and replaces cleanly', () => {
  const content = 'See [[dai';
  const match = getWikiAutocompleteAtCursor(content, content.length);
  assert.ok(match);
  assert.equal(match.query, 'dai');
  assert.equal(match.startIndex, 4);

  const applied = applyWikiAutocomplete(content, match, 'Daily Notes');
  assert.equal(applied.content, 'See [[Daily Notes]]');
  assert.equal(applied.cursorPosition, 'See [[Daily Notes]]'.length);

  assert.equal(getWikiAutocompleteAtCursor('Done [[Daily Notes]] ', 21), null);
});

test('renameWikiLinksInContent preserves aliases and updates matching targets only', () => {
  const md = 'Go to [[Old Title]] or [[Old Title|Custom]] or [[Other]].';
  const updated = renameWikiLinksInContent(md, 'Old Title', 'New Title');
  assert.equal(updated, 'Go to [[New Title]] or [[New Title|Custom]] or [[Other]].');
});

test('filterNotes and generateUniqueTitle work as expected', () => {
  const vault = createTestFixture();
  const filtered = filterNotes(vault.notes, 'backlinks', null);
  assert.equal(filtered.some((n) => n.title === 'Daily Notes'), true);

  const tagged = filterNotes(vault.notes, '', 'pkm');
  assert.equal(tagged.length >= 2, true);

  assert.equal(generateUniqueTitle(vault.notes, 'Welcome'), 'Welcome 2');
  assert.equal(generateUniqueTitle(vault.notes, 'Brand New'), 'Brand New');
  assert.equal(countWords('Hello **world** [[Link]]'), 3);
});

test('buildGraphData and stepForceLayout handle global and local scopes', () => {
  const vault = createTestFixture();
  const globalGraph = buildGraphData(vault.notes, 'global', 'note-welcome', true);
  assert.ok(globalGraph.nodes.length >= vault.notes.length);
  assert.ok(globalGraph.edges.length >= 4);

  const beforeX = globalGraph.nodes[0].x;
  stepForceLayout(globalGraph.nodes, globalGraph.edges, null, 1);
  assert.notEqual(globalGraph.nodes[0].x, beforeX);

  const localGraph = buildGraphData(vault.notes, 'local', 'note-graph', false);
  assert.equal(localGraph.nodes.some((n) => n.id === 'note-graph'), true);
});
