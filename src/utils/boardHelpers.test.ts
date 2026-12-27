import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard } from './boards';
import {
  bringItemToFront,
  buildBoardSvgString,
  computeAlignmentGuides,
  computeBoardBounds,
  computeFitViewport,
  duplicateBoardItem,
  getItemsInFrame,
  isItemInsideFrame,
  sendItemToBack,
  snapValue,
} from './boardHelpers';
import { DEFAULT_SETTINGS, parseSettings } from './settings';
import type { BoardItem, Note } from '../types/vault';

describe('boardHelpers', () => {
  it('snaps coordinates to nearest grid increment', () => {
    assert.equal(snapValue(29, 20), 20);
    assert.equal(snapValue(31, 20), 40);
    assert.equal(snapValue(-12, 20), -20);
  });

  it('computes magnetic alignment guides near sibling edges and centers', () => {
    const others: BoardItem[] = [
      { id: 'a', kind: 'sticky', x: 100, y: 100, width: 100, height: 100 },
    ];
    const result = computeAlignmentGuides({ x: 103, y: 240, width: 100, height: 80 }, others, 6);
    assert.equal(result.x, 100);
    assert.equal(result.guides.length, 1);
    assert.equal(result.guides[0].axis, 'x');
    assert.equal(result.guides[0].position, 100);
  });

  it('detects unlocked items inside a frame and excludes locked or frame items', () => {
    const frame: BoardItem = { id: 'f1', kind: 'frame', x: 0, y: 0, width: 300, height: 250 };
    const inside: BoardItem = { id: 'n1', kind: 'sticky', x: 40, y: 40, width: 80, height: 60 };
    const locked: BoardItem = { id: 'n2', kind: 'sticky', x: 60, y: 60, width: 80, height: 60, locked: true };
    const outside: BoardItem = { id: 'n3', kind: 'sticky', x: 400, y: 40, width: 80, height: 60 };
    const nestedFrame: BoardItem = { id: 'f2', kind: 'frame', x: 20, y: 20, width: 100, height: 100 };

    assert.equal(isItemInsideFrame(inside, frame), true);
    assert.equal(isItemInsideFrame(outside, frame), false);
    assert.equal(isItemInsideFrame(nestedFrame, frame), false);

    const movable = getItemsInFrame([frame, inside, locked, outside, nestedFrame], frame);
    assert.deepEqual(movable.map((i) => i.id), ['n1']);
  });

  it('supports bringItemToFront, sendItemToBack, and duplicateBoardItem', () => {
    const items: BoardItem[] = [
      { id: 'a', kind: 'sticky', x: 0, y: 0, width: 100, height: 100, zIndex: 1 },
      { id: 'b', kind: 'sticky', x: 50, y: 50, width: 100, height: 100, zIndex: 4 },
    ];
    const fronted = bringItemToFront(items, 'a');
    assert.ok((fronted.find((i) => i.id === 'a')?.zIndex ?? 0) > 4);

    const backed = sendItemToBack(items, 'b');
    assert.ok((backed.find((i) => i.id === 'b')?.zIndex ?? 0) < 1);

    const checklistItem: BoardItem = {
      id: 'c1',
      kind: 'checklist',
      x: 10,
      y: 20,
      width: 220,
      height: 160,
      locked: true,
      checklist: [{ id: 'k1', text: 'Task', done: false }],
    };
    const copy = duplicateBoardItem(checklistItem, 30);
    assert.notEqual(copy.id, checklistItem.id);
    assert.equal(copy.x, 40);
    assert.equal(copy.y, 50);
    assert.equal(copy.locked, false);
    assert.notEqual(copy.checklist?.[0].id, 'k1');
  });

  it('computes board bounds, fit viewport, and SVG export containing new item kinds', () => {
    const board = createBoard('Test Board', null);
    const note: Note = {
      id: 'note-1',
      title: 'Project Spec',
      content: 'Live body text',
      folderId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    board.items = [
      { id: 'f1', kind: 'frame', label: 'Sprint 1', x: 0, y: 0, width: 400, height: 300 },
      { id: 's1', kind: 'shape', shapeKind: 'diamond', fillMode: 'solid', borderStyle: 'dashed', color: '#fafafa', text: 'Decide', x: 40, y: 60, width: 120, height: 120 },
      { id: 'c1', kind: 'checklist', label: 'Tasks', x: 200, y: 60, width: 180, height: 120, checklist: [{ id: 't1', text: 'Ship it', done: true }] },
      { id: 'n1', kind: 'note', noteId: 'note-1', x: 200, y: 200, width: 180, height: 90 },
    ];
    const bounds = computeBoardBounds(board);
    assert.ok(bounds !== null);
    assert.equal(bounds!.minX, 0);
    assert.equal(bounds!.maxX, 400);

    const vp = computeFitViewport(bounds!, 1000, 700, 50);
    assert.ok(vp.zoom >= 0.25 && vp.zoom <= 2);

    const svg = buildBoardSvgString(board, [note]);
    assert.ok(svg.includes('<svg'));
    assert.ok(svg.includes('Sprint 1'));
    assert.ok(svg.includes('Decide'));
    assert.ok(svg.includes('Ship it'));
    assert.ok(svg.includes('Project Spec'));
  });
});

describe('Quick Access setting', () => {
  it('defaults showQuickAccessOnHome to true and persists boolean false', () => {
    assert.equal(DEFAULT_SETTINGS.showQuickAccessOnHome, true);
    assert.equal(parseSettings({ showQuickAccessOnHome: false }).showQuickAccessOnHome, false);
    assert.equal(parseSettings({}).showQuickAccessOnHome, true);
  });
});
