import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CROP_VIEWPORT_HEIGHT,
  CROP_VIEWPORT_WIDTH,
  EXPORT_HEIGHT,
  EXPORT_WIDTH,
  FOLDER_COVER_ASPECT,
  clampCropOffset,
  computeCropTransform,
  computeExportDrawRect,
} from './folderCoverCrop';
import { expandFolderPath, getAncestorFolderIds, sortFoldersPinnedFirst } from './folderTree';
import { indentMarkdownLines, insertMarkdownTable, outdentMarkdownLines } from './formatting';
import type { Folder } from '../types/vault';

describe('folderCoverCrop', () => {
  it('maintains exact 1.55:1 landscape ratio for viewport and export canvas', () => {
    assert.ok(Math.abs(CROP_VIEWPORT_WIDTH / CROP_VIEWPORT_HEIGHT - FOLDER_COVER_ASPECT) < 0.001);
    assert.ok(Math.abs(EXPORT_WIDTH / EXPORT_HEIGHT - FOLDER_COVER_ASPECT) < 0.001);
  });

  it('fills the entire 1.55:1 frame edge-to-edge for portrait and square images at 1.0x zoom', () => {
    const portrait = computeCropTransform(800, 1200, 1);
    assert.ok(Math.abs(portrait.displayW - CROP_VIEWPORT_WIDTH) < 0.01);
    assert.ok(portrait.displayH > CROP_VIEWPORT_HEIGHT);
    assert.equal(portrait.maxOffsetX, 0);
    assert.ok(portrait.maxOffsetY > 0);

    const square = computeCropTransform(1000, 1000, 1);
    assert.ok(Math.abs(square.displayW - CROP_VIEWPORT_WIDTH) < 0.01);
    assert.ok(Math.abs(square.displayH - CROP_VIEWPORT_WIDTH) < 0.01);
    assert.equal(square.maxOffsetX, 0);
    assert.ok(square.maxOffsetY > 0);
  });

  it('fills the entire frame vertically for wide panoramic images at 1.0x zoom', () => {
    const wide = computeCropTransform(2400, 800, 1);
    assert.ok(Math.abs(wide.displayH - CROP_VIEWPORT_HEIGHT) < 0.01);
    assert.ok(wide.displayW > CROP_VIEWPORT_WIDTH);
    assert.ok(wide.maxOffsetX > 0);
    assert.equal(wide.maxOffsetY, 0);
  });

  it('allows panning only along axes that exceed the crop frame when zoomed in', () => {
    const zoomed = computeCropTransform(1550, 1000, 2);
    assert.ok(zoomed.maxOffsetX > 0);
    assert.ok(zoomed.maxOffsetY > 0);
    const clamped = clampCropOffset(999, -999, zoomed.maxOffsetX, zoomed.maxOffsetY);
    assert.equal(clamped.x, zoomed.maxOffsetX);
    assert.equal(clamped.y, -zoomed.maxOffsetY);
  });

  it('maps preview dimensions accurately to export canvas coordinates', () => {
    const rect = computeExportDrawRect(1550, 1000, 1, 0, 0);
    assert.ok(Math.abs(rect.drawX) < 0.01);
    assert.ok(Math.abs(rect.drawY) < 0.01);
    assert.ok(Math.abs(rect.drawW - EXPORT_WIDTH) < 0.01);
    assert.ok(Math.abs(rect.drawH - EXPORT_HEIGHT) < 0.01);
  });
});

describe('folderTree ancestor expansion', () => {
  const folders: Folder[] = [
    { id: 'root', name: 'Root', parentId: null, createdAt: 1 },
    { id: 'mid', name: 'Mid', parentId: 'root', createdAt: 2 },
    { id: 'leaf', name: 'Leaf', parentId: 'mid', createdAt: 3 },
    { id: 'other', name: 'Other', parentId: null, createdAt: 4 },
  ];

  it('returns target folder and all ancestors up to root', () => {
    assert.deepEqual(getAncestorFolderIds(folders, 'leaf'), ['leaf', 'mid', 'root']);
    assert.deepEqual(getAncestorFolderIds(folders, 'root'), ['root']);
    assert.deepEqual(getAncestorFolderIds(folders, null), []);
  });

  it('guards against cyclic parent pointers', () => {
    const cyclic: Folder[] = [
      { id: 'a', name: 'A', parentId: 'b', createdAt: 1 },
      { id: 'b', name: 'B', parentId: 'a', createdAt: 2 },
    ];
    assert.deepEqual(getAncestorFolderIds(cyclic, 'a'), ['a', 'b']);
  });

  it('expands target folder path without duplicates and preserves ref when unchanged', () => {
    const expanded = expandFolderPath(['other'], folders, 'leaf');
    assert.deepEqual(expanded, ['other', 'leaf', 'mid', 'root']);
    const unchanged = expandFolderPath(expanded, folders, 'mid');
    assert.equal(unchanged, expanded);
    assert.equal(expandFolderPath(expanded, folders, null), expanded);
  });

  it('sorts pinned folders before unpinned folders alphabetically', () => {
    const list: Folder[] = [
      { id: 'c', name: 'Zebra', parentId: null, createdAt: 1, pinned: true },
      { id: 'a', name: 'Alpha', parentId: null, createdAt: 2 },
      { id: 'b', name: 'Beta', parentId: null, createdAt: 3, pinned: true },
      { id: 'd', name: 'Gamma', parentId: null, createdAt: 4 },
    ];
    assert.deepEqual(
      sortFoldersPinnedFirst(list).map((f) => f.id),
      ['b', 'c', 'a', 'd']
    );
  });
});

describe('markdown indent, outdent, and table helpers', () => {
  it('indents list line from line start and plain text at caret', () => {
    const listRes = indentMarkdownLines('- Item one', 6, 6);
    assert.equal(listRes.content, '  - Item one');
    assert.equal(listRes.selectionStart, 8);

    const plainRes = indentMarkdownLines('hello', 5, 5);
    assert.equal(plainRes.content, 'hello  ');
    assert.equal(plainRes.selectionStart, 7);
  });

  it('indents and outdents multi-line selections cleanly', () => {
    const indented = indentMarkdownLines('- One\n- Two', 0, 11);
    assert.equal(indented.content, '  - One\n  - Two');

    const outdented = outdentMarkdownLines(indented.content, indented.selectionStart, indented.selectionEnd);
    assert.equal(outdented.content, '- One\n- Two');
  });

  it('inserts a clean Markdown table and selects first header cell', () => {
    const res = insertMarkdownTable('Intro', 5, 5);
    assert.ok(res.content.includes('| Column 1 | Column 2 | Column 3 |'));
    assert.equal(res.content.slice(res.selectionStart, res.selectionEnd), 'Column 1');
  });
});
