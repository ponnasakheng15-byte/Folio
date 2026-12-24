import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDateNoteCountMap,
  formatDateKey,
  getMonthGridDays,
  getNotesForDate,
  parseDateKey,
  resolveNoteDateKey,
  shiftMonth,
} from './calendar.ts';
import {
  applyInlineColor,
  detectActiveFormats,
  setLineHeading,
  toggleInlineFormat,
  toggleLinePrefix,
} from './formatting.ts';
import { parseInline } from './markdown.ts';
import type { Note } from '../types/vault.ts';

test('calendar date keys parse, format, and shift across year boundaries', () => {
  assert.equal(formatDateKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.deepEqual(parseDateKey('2026-12-24'), { year: 2026, month: 11, day: 24 });
  assert.equal(parseDateKey('2026-02-30'), null);
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
});

test('getMonthGridDays returns 42 aligned cells with accurate today and month flags', () => {
  const cells = getMonthGridDays(2026, 11, '2026-12-24');
  assert.equal(cells.length, 42);
  const decCells = cells.filter((c) => c.isCurrentMonth);
  assert.equal(decCells.length, 31);
  const today = cells.find((c) => c.isToday);
  assert.equal(today?.dateKey, '2026-12-24');
});

test('calendar matches notes via explicit dateKey or YYYY-MM-DD title prefix', () => {
  const notes: Note[] = [
    { id: '1', title: '2026-12-24', content: 'A', folderId: null, createdAt: 1, updatedAt: 10 },
    { id: '2', title: 'Sprint Retro', content: 'B', folderId: null, dateKey: '2026-12-24', createdAt: 2, updatedAt: 20 },
    { id: '3', title: '2026-12-25 Holiday', content: 'C', folderId: null, createdAt: 3, updatedAt: 30 },
    { id: '4', title: 'Welcome', content: 'D', folderId: null, createdAt: 4, updatedAt: 40 },
  ];
  assert.equal(resolveNoteDateKey(notes[0]), '2026-12-24');
  assert.equal(resolveNoteDateKey(notes[1]), '2026-12-24');
  assert.equal(resolveNoteDateKey(notes[2]), '2026-12-25');
  assert.equal(resolveNoteDateKey(notes[3]), null);

  const counts = buildDateNoteCountMap(notes);
  assert.equal(counts.get('2026-12-24'), 2);
  assert.equal(counts.get('2026-12-25'), 1);

  const dayNotes = getNotesForDate(notes, '2026-12-24');
  assert.deepEqual(dayNotes.map((n) => n.id), ['2', '1']);
});

test('formatting toggles wrap and unwrap inline markers cleanly', () => {
  const wrapped = toggleInlineFormat('hello world', 6, 11, '**', 'bold');
  assert.equal(wrapped.content, 'hello **world**');

  const unwrapped = toggleInlineFormat(wrapped.content, wrapped.selectionStart, wrapped.selectionEnd, '**', 'bold');
  assert.equal(unwrapped.content, 'hello world');

  const wrappedSel = toggleInlineFormat('==glow==', 0, 8, '==', 'text');
  assert.equal(wrappedSel.content, 'glow');
});

test('detectActiveFormats identifies inline marks, headings, lists, and colors', () => {
  const boldText = 'Say **hello** now';
  assert.equal(detectActiveFormats(boldText, 6, 11).bold, true);
  assert.equal(detectActiveFormats(boldText, 0, 3).bold, false);

  const heading = '## Overview';
  assert.equal(detectActiveFormats(heading, 4, 4).headingLevel, 2);

  const task = '- [ ] Ship feature';
  assert.equal(detectActiveFormats(task, 7, 7).taskList, true);
  assert.equal(detectActiveFormats(task, 7, 7).bulletList, false);

  const colored = '<span style="color:#f43f5e">alert</span>';
  assert.equal(detectActiveFormats(colored, 28, 33).hasTextColor, true);
});

test('setLineHeading, toggleLinePrefix, and applyInlineColor mutate cleanly', () => {
  assert.equal(setLineHeading('Title', 0, 5, 2).content, '## Title');
  assert.equal(setLineHeading('## Title', 0, 8, 0).content, 'Title');

  const list = toggleLinePrefix('one\ntwo', 0, 7, 'task');
  assert.equal(list.content, '- [ ] one\n- [ ] two');
  assert.equal(toggleLinePrefix(list.content, 0, list.content.length, 'task').content, 'one\ntwo');

  const painted = applyInlineColor('focus', 0, 5, 'text', '#38bdf8');
  assert.equal(painted.content, '<span style="color:#38bdf8">focus</span>');
  const cleared = applyInlineColor(painted.content, 0, painted.content.length, 'text', null);
  assert.equal(cleared.content, 'focus');
});

test('parseInline safely parses ==highlight== and allowlisted hex color/mark spans', () => {
  const tokens = parseInline('==warm== <span style="color:#f43f5e">red</span> <span style="color:javascript:alert(1)">bad</span>');
  assert.equal(tokens[0].type, 'highlight');
  assert.equal(tokens[2].type, 'styled');
  if (tokens[2].type === 'styled') {
    assert.equal(tokens[2].styleKind, 'color');
    assert.equal(tokens[2].color, '#f43f5e');
  }
  // Unsafe style value must remain plain text (merged with preceding space)
  assert.equal(tokens[3].type, 'text');
  assert.equal(tokens.length, 4);
});
