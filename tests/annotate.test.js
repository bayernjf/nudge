import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeRect, arrowWings, toNatural, round1 } from '../dist/annotate.js';

test('normalizeRect keeps a positive rect when corners are reversed', () => {
  assert.deepEqual(normalizeRect(10, 20, 30, 40), { x: 10, y: 20, w: 20, h: 20 });
  assert.deepEqual(normalizeRect(30, 40, 10, 20), { x: 10, y: 20, w: 20, h: 20 });
  assert.deepEqual(normalizeRect(5, 5, 5, 5), { x: 5, y: 5, w: 0, h: 0 });
});

test('arrowWings points back toward the start and flank the shaft', () => {
  const wings = arrowWings(0, 0, 100, 0, 12);
  // Both wings should sit behind the head point and symmetric about the shaft.
  assert.ok(wings.hx1 < 100 && wings.hx2 < 100);
  assert.ok(wings.hy1 > 0 && wings.hy2 < 0);
  assert.equal(round1(wings.hy1), -round1(wings.hy2));
  assert.equal(round1(wings.hx1), round1(wings.hx2));
});

test('toNatural scales a CSS pixel position into natural pixels', () => {
  assert.deepEqual(toNatural(50, 25, 200, 100, 1000, 500), { x: 250, y: 125 });
  assert.deepEqual(toNatural(0, 0, 0, 100, 100, 100), { x: 0, y: 0 });
});

test('round1 rounds to one decimal without widening the stored payload', () => {
  assert.equal(round1(12.345), 12.3);
  assert.equal(round1(12.35), 12.4);
  assert.equal(round1(7), 7);
});
