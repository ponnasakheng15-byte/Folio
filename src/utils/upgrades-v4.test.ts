import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyFileKind,
  inferMimeTypeFromExt,
} from './fileStore';
import {
  detectCalendarSwipeDelta,
  getCalendarEntryPreviewLabel,
} from './calendar';
import {
  findIssueInSelection,
  findSpellingIssues,
  getAutoCorrectReplacement,
  getSpellingSuggestions,
  registerHunspellDictionary,
} from './spellcheck';
import { formatFolderPreviewDate, getNextDefaultFolderName } from './folderTree';
import { deriveFolderSleeveColors } from './colorExtract';

registerHunspellDictionary(
  fs.readFileSync(path.resolve('node_modules/dictionary-en/index.aff'), 'utf8'),
  fs.readFileSync(path.resolve('node_modules/dictionary-en/index.dic'), 'utf8')
);

test('file MIME inference and classification handle audio, video, office, and pdf reliably', () => {
  assert.equal(inferMimeTypeFromExt('mp3', ''), 'audio/mpeg');
  assert.equal(inferMimeTypeFromExt('wav', 'application/octet-stream'), 'audio/wav');
  assert.equal(inferMimeTypeFromExt('mp4', ''), 'video/mp4');
  assert.equal(inferMimeTypeFromExt('docx', ''), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(inferMimeTypeFromExt('pdf', ''), 'application/pdf');
  assert.equal(classifyFileKind('mp3', inferMimeTypeFromExt('mp3')), 'audio');
  assert.equal(classifyFileKind('docx', inferMimeTypeFromExt('docx')), 'docx');
  assert.equal(classifyFileKind('xlsx', inferMimeTypeFromExt('xlsx')), 'xlsx');
  assert.equal(classifyFileKind('pptx', inferMimeTypeFromExt('pptx')), 'pptx');
  assert.equal(classifyFileKind('pdf', inferMimeTypeFromExt('pdf')), 'pdf');
  assert.equal(classifyFileKind('mp4', inferMimeTypeFromExt('mp4')), 'video');
});

test('calendar swipe intent detection separates horizontal month flips from vertical scrolling', () => {
  // Left swipe (positive deltaX) -> next month (+1)
  assert.equal(detectCalendarSwipeDelta(80, 10, 40), 1);
  // Right swipe (negative deltaX) -> previous month (-1)
  assert.equal(detectCalendarSwipeDelta(-80, 10, 40), -1);
  // Below threshold -> ignore
  assert.equal(detectCalendarSwipeDelta(28, 0, 40), 0);
  // Mostly vertical scroll -> ignore
  assert.equal(detectCalendarSwipeDelta(50, 60, 40), 0);
  // Diagonal with weak horizontal dominance -> ignore
  assert.equal(detectCalendarSwipeDelta(45, 40, 40), 0);
});

test('calendar entry preview label uses custom title or falls back to content', () => {
  assert.equal(
    getCalendarEntryPreviewLabel({ dateKey: '2026-12-26', title: 'ANNIVERSARY', content: '' }),
    'ANNIVERSARY'
  );
  assert.equal(
    getCalendarEntryPreviewLabel({
      dateKey: '2026-12-26',
      title: '2026-12-26',
      content: 'Dinner at 7pm',
    }),
    'Dinner at 7pm'
  );
  assert.equal(
    getCalendarEntryPreviewLabel({ dateKey: '2026-12-26', title: '2026-12-26', content: '' }),
    '2026-12-26'
  );
});

test('spellchecker flags gibberish and commonly misspelled words with #1 typo suggestions', () => {
  const text = 'Testing assd asdasdas teh recieve definately seperate occured untill wich becuase wierd tommorow';
  const issues = findSpellingIssues(text);
  const flagged = new Set(issues.map((i) => i.word));

  for (const w of [
    'assd',
    'asdasdas',
    'teh',
    'recieve',
    'definately',
    'seperate',
    'occured',
    'untill',
    'wich',
    'becuase',
    'wierd',
    'tommorow',
  ]) {
    assert.ok(flagged.has(w), `Expected "${w}" to be flagged as misspelled`);
  }

  assert.equal(getSpellingSuggestions('recieve', 5)[0], 'receive');
  assert.equal(getSpellingSuggestions('definately', 5)[0], 'definitely');
  assert.equal(getSpellingSuggestions('teh', 5)[0], 'the');
  assert.equal(getAutoCorrectReplacement('seperate'), 'separate');
  assert.equal(getAutoCorrectReplacement('tommorow'), 'tomorrow');

  // Verify selection range lookup detects highlighted misspelled words
  const idx = text.indexOf('recieve');
  const found = findIssueInSelection(issues, idx, idx + 'recieve'.length);
  assert.equal(found?.word, 'recieve');
});

test('spellchecker accepts requested valid words and ignores code/tags/urls/wiki-links', () => {
  const validSentence = [
    'accommodate achieve apparent argument beginning believe business calendar category committed',
    'conscience definitely embarrass environment existence experience foreign government grammar',
    'guarantee independent intelligence knowledge maintenance necessary noticeable occasion',
    'occurrence parallel perseverance possession privilege pronunciation publicly questionnaire',
    'receipt receive recommend reference relevant rhythm schedule separate successful supersede',
    'surprise tomorrow truly until weird',
    'Code `asdasdas` and [[assd]] and #wierd and https://example.com/recieve',
  ].join(' ');

  const issues = findSpellingIssues(validSentence);
  assert.equal(
    issues.length,
    0,
    `Unexpected false positives: ${issues.map((i) => i.word).join(', ')}`
  );
});

test('spellchecker validates modern everyday words, inflections, preserves suggestion casing, and ignores Khmer script', () => {
  const everyday = [
    '# Untitled',
    'Unknown bro sis bruh okay ok app apps wifi pdf docx xlsx pptx md',
    'emoji emojis screenshot screenshots sidebar dropdown popover tooltip toolbar',
    'darkmode lightmode offline online sync synced unpin todo todos',
    'changelog roadmap workflow workspace metadata autofill autocorrect',
    'running unhappy cats definitely',
    'សួស្តីកម្ពុជា ភាសាខ្មែរ mixed សួស្តីbro Hello ភាសាខ្មែរ world',
  ].join('\n');

  const issues = findSpellingIssues(everyday);
  assert.equal(
    issues.length,
    0,
    `Unexpected false positives: ${issues.map((i) => i.word).join(', ')}`
  );

  assert.equal(getSpellingSuggestions('Definately', 5)[0], 'Definitely');
  assert.equal(getSpellingSuggestions('definately', 5)[0], 'definitely');
  assert.equal(getSpellingSuggestions('DEFINATELY', 5)[0], 'DEFINITELY');
});

test('folder naming, preview date formatting, and sleeve color derivation behave deterministically', () => {
  const mkFolder = (id: string, name: string, parentId: string | null) => ({
    id,
    name,
    parentId,
    createdAt: 1,
  });

  assert.equal(getNextDefaultFolderName([], null), 'New Folder');
  assert.equal(getNextDefaultFolderName([mkFolder('1', 'new folder', null)], null), 'New Folder 2');
  assert.equal(
    getNextDefaultFolderName(
      [mkFolder('1', 'New Folder', null), mkFolder('2', 'New Folder 2', null)],
      null
    ),
    'New Folder 3'
  );
  // Different parent scope starts fresh at "New Folder"
  assert.equal(
    getNextDefaultFolderName([mkFolder('1', 'New Folder', null)], 'sub-parent'),
    'New Folder'
  );

  const sampleDate = new Date(2025, 4, 7, 16, 34, 0); // Wed, 07 May 2025 16:34
  assert.equal(formatFolderPreviewDate(sampleDate.getTime()), 'Wed, 07 May 2025 16:34');

  const darkSleeve = deriveFolderSleeveColors('#2563eb');
  assert.equal(darkSleeve.isLightBase, false);
  assert.equal(darkSleeve.text, '#ffffff');
  assert.notEqual(darkSleeve.tabBack, darkSleeve.base);
  assert.notEqual(darkSleeve.flapTop, darkSleeve.base);

  const lightSleeve = deriveFolderSleeveColors('#f4f4f5');
  assert.equal(lightSleeve.isLightBase, true);
  assert.equal(lightSleeve.text, '#09090b');
});
