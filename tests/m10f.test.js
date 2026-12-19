import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

import {
  buildCreateCardBody,
  buildDescription,
  buildInlineCard,
  DEFAULTS,
  DESCRIPTION_LABELS_EN,
  shouldAutorun,
} from '../dist/capture.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const zeusRoot = process.env.ZEUS_REPO ? resolve(process.env.ZEUS_REPO) : resolve(repoRoot, '..', 'zeus');

const assignee = { type: 'agent', id: 'codebuddy', name: 'codebuddy' };

test('per-card autorun checkbox wins over the saved default and requires an assignee', () => {
  assert.equal(shouldAutorun({ autorunAfterCreate: true }, { assignee }), true);
  assert.equal(shouldAutorun({ autorunAfterCreate: false }, { assignee }), false);

  // An explicit per-card choice is the gesture the user just made.
  assert.equal(shouldAutorun({ autorunAfterCreate: false }, { assignee, autorun: true }), true);
  assert.equal(shouldAutorun({ autorunAfterCreate: true }, { assignee, autorun: false }), false);

  // No assignee means there is nothing to dispatch, regardless of the checkbox.
  assert.equal(shouldAutorun({ autorunAfterCreate: true }, { assignee: null, autorun: true }), false);
  assert.equal(shouldAutorun({ autorunAfterCreate: true }, { assignee: null }), false);
  assert.equal(DEFAULTS.autorunAfterCreate, true);
});

test('per-card autorun stays out of the create body zeus receives', () => {
  const body = buildCreateCardBody({
    title: 't',
    description: 'd',
    acceptance: '',
    assignee,
    repo: '/Users/me/nudge',
    autorun: true,
  });
  assert.equal('autorun' in body, false);
  assert.equal(body.repo, '/Users/me/nudge');
});

const capture = {
  anchor: {
    selector: '#save',
    tag: 'button',
    text: '保存',
    attrs: {},
    rect: { x: 0, y: 0, width: 10, height: 10 },
    styles: {},
    component: null,
  },
  page: {
    url: 'https://example.com/a',
    title: 'A',
    viewport: { width: 1280, height: 800 },
    dpr: 2,
    theme: 'light',
  },
  note: '',
  acceptance: '',
  screenshot: null,
  annotations: [],
  capturedAt: '2026-12-18T10:00:00.000Z',
};

test('nudge description keeps the structure zeus reads back for nudge provenance', async (t) => {
  const description = buildDescription(
    capture,
    '按钮被裁掉了',
    '/Users/me/nudge',
    '/Users/me/Downloads/nudge/shot.png',
  );
  for (const heading of ['## 定位', '## 证据', '## 约束']) {
    assert.ok(description.includes(heading), `missing ${heading}`);
  }
  assert.ok(description.includes('只修改 zeus 当前隔离 worktree'));

  const insightPath = join(zeusRoot, 'dist', 'board', 'insight.js');
  if (!existsSync(insightPath)) {
    t.diagnostic(`zeus insights build not found at ${insightPath}; skipping cross-repo parser check`);
    return;
  }
  const { parseNudgeCapture } = await import(pathToFileURL(insightPath).href);
  const parsed = parseNudgeCapture(description);
  assert.equal(parsed.pageUrl, 'https://example.com/a');
  assert.equal(parsed.element, '#save');
  assert.equal(parsed.text, '保存');
  assert.equal(parsed.repo, 'nudge');
  assert.equal(parsed.screenshot, '/Users/me/Downloads/nudge/shot.png');

  const inline = buildInlineCard(capture, '按钮被裁掉了', '', assignee, '/Users/me/nudge', '/tmp/s.png');
  assert.equal(inline.autorun, undefined);

  const enDescription = buildDescription(capture, 'button clipped', '/Users/me/nudge', '/tmp/s.png', DESCRIPTION_LABELS_EN);
  const enParsed = parseNudgeCapture(enDescription);
  assert.equal(enParsed.pageUrl, 'https://example.com/a');
  assert.equal(enParsed.element, '#save');
  assert.equal(enParsed.text, '保存');
  assert.equal(enParsed.repo, 'nudge');
  assert.equal(enParsed.screenshot, '/tmp/s.png');
});

test('both hosts keep the fixed field order and the shared autorun/status contract', () => {
  const content = readFileSync(join(repoRoot, 'dist', 'content.js'), 'utf8');
  const editorHtml = readFileSync(join(repoRoot, 'dist', 'editor.html'), 'utf8');
  const editor = readFileSync(join(repoRoot, 'dist', 'editor.js'), 'utf8');

  const contentOrder = ['textarea class="note"', 'textarea class="acceptance"', 'class="assignee"', 'class="repo"', 'class="autorun"'];
  const positions = contentOrder.map((needle) => content.indexOf(needle));
  assert.ok(positions.every((pos) => pos >= 0), `missing content field: ${positions}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'in-page field order drifted');

  const editorOrder = ['id="note"', 'id="acceptance"', 'id="assignee"', 'id="repo"', 'id="autorun"'];
  const editorPositions = editorOrder.map((needle) => editorHtml.indexOf(needle));
  assert.ok(editorPositions.every((pos) => pos >= 0), `missing editor field: ${editorPositions}`);
  assert.deepEqual([...editorPositions].sort((a, b) => a - b), editorPositions, 'editor field order drifted');

  for (const source of [content, editor]) {
    assert.ok(source.includes("card_autorun"));
    assert.ok(source.includes("card_creating"));
    assert.ok(source.includes("card_open_board"));
    assert.ok(source.includes("nudge.open-board"));
    assert.ok(source.includes('autorun'));
  }
  assert.equal(content.includes('class="status-link"') || content.includes("className = 'status-link'"), true);
  assert.ok(editor.includes("className = 'status-link'"));
  // Both hosts validate description before repo and use the same guidance text.
  for (const source of [content, editor]) {
    const pick = source.indexOf('card_pick_first');
    const repo = source.indexOf('card_repo_required');
    assert.ok(pick >= 0 && repo >= 0, 'missing shared validation strings');
    assert.ok(pick < repo, 'description validation should run before repo validation');
  }
});
