import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDescription, boardUrl, isResumableCapture, shotFileName, titleFor } from '../dist/capture.js';

function fakeCapture(overrides = {}) {
  return {
    anchor: {
      selector: '#header-search-input',
      tag: 'input',
      text: 'Search projects...',
      attrs: {},
      rect: { x: 0, y: 0, width: 10, height: 10 },
      styles: {},
      component: null,
    },
    page: {
      url: 'https://example.com/',
      title: 'Example',
      viewport: { width: 1358, height: 876 },
      dpr: 2,
      theme: 'dark',
    },
    note: '',
    acceptance: '',
    screenshot: null,
    annotations: [],
    capturedAt: '2026-12-12T04:30:05.000Z',
    ...overrides,
  };
}

test('shotFileName turns the selector into a readable slug', () => {
  const name = shotFileName('#header-search-input', new Date(2026, 11, 12, 4, 30, 5).toISOString());
  assert.equal(name, '20261212-043005-header-search-input.png');
});

test('shotFileName falls back to "element" for a selector with no alphanumerics', () => {
  const name = shotFileName('>>>', new Date(2026, 11, 12, 4, 30, 5).toISOString());
  assert.equal(name, '20261212-043005-element.png');
});

test('shotFileName caps a very long selector at 40 characters', () => {
  const name = shotFileName(`#${'a'.repeat(120)}`, new Date(2026, 11, 12, 4, 30, 5).toISOString());
  const slug = name.replace(/^\d{8}-\d{6}-/, '').replace(/\.png$/, '');
  assert.equal(slug.length, 40);
});

test('shotFileName survives an unparsable timestamp', () => {
  assert.equal(shotFileName('#a', 'not-a-date'), 'unknown-a.png');
});

test('buildDescription includes the screenshot path when one is given', () => {
  const body = buildDescription(fakeCapture(), '这里要分隔', 'bayjf', '/Users/me/Downloads/nudge/x.png');
  assert.match(body, /### 截图\n\/Users\/me\/Downloads\/nudge\/x\.png/);
  assert.match(body, /### 锚点/);
});

test('buildDescription omits the screenshot section when the path is missing', () => {
  for (const value of [null, undefined, '']) {
    const body = buildDescription(fakeCapture(), 'note', 'bayjf', value);
    assert.equal(body.includes('### 截图'), false);
  }
});

test('buildDescription puts a repo label in the anchor block, not an absolute checkout path', () => {
  const body = buildDescription(fakeCapture(), '', '/Users/me/000mycodes/zeus');
  assert.match(body, /- repo：zeus/);
  assert.doesNotMatch(body, /\/Users\/me\/000mycodes\/zeus/);
});

test('buildDescription tells agents to stay in the zeus worktree', () => {
  const body = buildDescription(fakeCapture(), '', 'zeus');
  assert.match(body, /只修改 zeus 当前隔离 worktree/);
  assert.match(body, /不要 cd 到卡片中的任何宿主绝对路径/);
});

test('boardUrl appends /board and trims trailing slashes', () => {
  assert.equal(boardUrl('http://127.0.0.1:8790'), 'http://127.0.0.1:8790/board');
  assert.equal(boardUrl('http://127.0.0.1:8790///'), 'http://127.0.0.1:8790/board');
  assert.equal(boardUrl('  http://127.0.0.1:8790/  '), 'http://127.0.0.1:8790/board');
});

test('boardUrl falls back to the default base when the setting is blank', () => {
  assert.equal(boardUrl(''), 'http://127.0.0.1:8787/board');
  assert.equal(boardUrl('   '), 'http://127.0.0.1:8787/board');
});

test('titleFor prefers the first note line', () => {
  assert.equal(titleFor(fakeCapture(), '第一行\n第二行'), '第一行');
});

test('titleFor falls back to element text, then selector', () => {
  assert.equal(titleFor(fakeCapture(), ''), 'Search projects...');
  const bare = fakeCapture();
  bare.anchor.text = '';
  assert.equal(titleFor(bare, ''), '#header-search-input');
});

test('isResumableCapture keeps the resume entry honest', () => {
  assert.equal(isResumableCapture(null), false);
  assert.equal(isResumableCapture(undefined), false);
  assert.equal(isResumableCapture({}), false);
  assert.equal(isResumableCapture({ anchor: fakeCapture().anchor }), false);
  assert.equal(isResumableCapture({ page: fakeCapture().page }), false);
  assert.equal(isResumableCapture(fakeCapture()), true);
});
