import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

import {
  BOARD_STATUSES,
  CARD_FIELDS,
  PARTICIPANT_TYPES,
  buildCreateCardBody,
  buildInlineCard,
  newClientRef,
  shouldAutorunDuplicate,
} from '../dist/capture.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const zeusRoot = process.env.ZEUS_REPO ? resolve(process.env.ZEUS_REPO) : resolve(repoRoot, '..', 'zeus');

function payload(overrides = {}) {
  return {
    title: '按钮和输入框贴在一起',
    description: '### 锚点\n- 元素：`#top`',
    acceptance: '两者之间应该有层级分隔',
    assignee: null,
    ...overrides,
  };
}

test('card body carries only fields zeus keeps', () => {
  const body = buildCreateCardBody(payload({ assignee: { type: 'agent', id: 'auriga', name: 'auriga' } }));
  for (const key of Object.keys(body)) {
    assert.ok(CARD_FIELDS.includes(key), `unexpected field: ${key}`);
  }
  // The screenshot path travels inside description; zeus has no field for it.
  assert.equal('screenshot' in body, false);
  // repo is only sent when the user picked one, so a card never carries ''.
  assert.equal('repo' in body, false);
  const withRepo = buildCreateCardBody(payload({ repo: '/Users/me/zeus' }));
  assert.equal(withRepo.repo, '/Users/me/zeus');
});

test('card body leaves the status to zeus so an assignee lands in todo', () => {
  const body = buildCreateCardBody(payload());
  assert.equal('status' in body, false);
  assert.equal(body.title, '按钮和输入框贴在一起');
  assert.equal(body.description, '### 锚点\n- 元素：`#top`');
  // The rule nudge now depends on: assignee implies todo, otherwise backlog.
  assert.ok(BOARD_STATUSES.includes('todo'));
});

test('blank acceptance is omitted, real acceptance is trimmed', () => {
  assert.equal('acceptance' in buildCreateCardBody(payload({ acceptance: '   ' })), false);
  assert.equal('acceptance' in buildCreateCardBody(payload({ acceptance: '' })), false);
  assert.equal(buildCreateCardBody(payload({ acceptance: '  要能点  ' })).acceptance, '要能点');
});

test('unassigned cards omit the assignee field entirely', () => {
  const body = buildCreateCardBody(payload({ assignee: null }));
  assert.equal('assignee' in body, false);
});

test('clientRef is sent trimmed and blank values are omitted', () => {
  const withRef = buildCreateCardBody(payload({ clientRef: '  nudge-0001  ' }));
  assert.equal(withRef.clientRef, 'nudge-0001');
  assert.equal('clientRef' in withRef, true);
  assert.equal('clientRef' in buildCreateCardBody(payload({ clientRef: '   ' })), false);
  assert.equal('clientRef' in buildCreateCardBody(payload()), false);
});

test('newClientRef mints unique, bounded keys with a nudge prefix', () => {
  const a = newClientRef();
  const b = newClientRef();
  assert.match(a, /^nudge-/);
  assert.notEqual(a, b);
  assert.ok(a.length <= 200);
  assert.ok(b.length <= 200);
});

test('duplicate replay autoruns only unstarted todo/backlog cards', () => {
  assert.equal(shouldAutorunDuplicate({ status: 'todo' }), true);
  assert.equal(shouldAutorunDuplicate({ status: 'backlog' }), true);
  assert.equal(shouldAutorunDuplicate({ status: 'in_progress' }), false);
  assert.equal(shouldAutorunDuplicate({ status: 'in_review' }), false);
  assert.equal(shouldAutorunDuplicate({ status: 'done' }), false);
  assert.equal(shouldAutorunDuplicate({ status: 'todo', execution: { orgTaskId: 't-1' } }), false);
  assert.equal(shouldAutorunDuplicate({}), false);
});

test('a selected assignee is sent as a bare {type,id,name} reference', () => {
  const ref = { type: 'role', id: 'pos:tier0-daily-auriga', name: 'auriga 文档执行岗 · auriga' };
  const body = buildCreateCardBody(payload({ assignee: ref }));
  assert.deepEqual(body.assignee, ref);
  assert.ok(PARTICIPANT_TYPES.includes(body.assignee.type));
  assert.notEqual(body.assignee, ref, 'assignee should be copied, not aliased');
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
  capturedAt: '2026-12-12T10:00:00.000Z',
};

test('inline card shares the editor title and description builders', () => {
  const built = buildInlineCard(
    capture,
    '按钮贴边\n太挤了',
    '  留 8px 间距  ',
    null,
    'nudge',
    '/Users/x/Downloads/nudge/shot.png',
  );
  assert.equal(built.title, '按钮贴边');
  assert.equal(built.acceptance, '留 8px 间距');
  assert.ok(built.description.includes('## 定位'));
  assert.ok(built.description.includes('/Users/x/Downloads/nudge/shot.png'));
});

test('inline card keeps empty acceptance empty and leaves unassigned cards null', () => {
  const built = buildInlineCard(capture, '只写备注', '   ', null, '');
  assert.equal(built.acceptance, '');
  assert.equal(built.assignee, null);
  assert.equal('acceptance' in buildCreateCardBody(built), false);
});

test('inline card carries the capture clientRef into the create body', () => {
  const withRef = { ...capture, clientRef: 'nudge-capture-1' };
  const built = buildInlineCard(withRef, '复用卡片', '验收通过', null, 'nudge');
  assert.equal(built.clientRef, 'nudge-capture-1');
  assert.equal(buildCreateCardBody(built).clientRef, 'nudge-capture-1');
  // Legacy captures without a key simply omit it instead of sending ''
  const legacy = buildInlineCard(capture, '旧捕获', '', null, 'nudge');
  assert.equal('clientRef' in legacy, false);
  assert.equal('clientRef' in buildCreateCardBody(legacy), false);
});

test('mirrors zeus board contract when the zeus checkout is available', (t) => {
  const servicePath = join(zeusRoot, 'src', 'board', 'service.ts');
  const modelPath = join(zeusRoot, 'src', 'board', 'model.ts');
  if (!existsSync(servicePath) || !existsSync(modelPath)) {
    t.diagnostic(`zeus checkout not found at ${zeusRoot}; skipping cross-repo drift check`);
    return;
  }

  const service = readFileSync(servicePath, 'utf8');
  const model = readFileSync(modelPath, 'utf8');

  const inputBlock = service.match(/export interface CreateBoardTaskInput \{([\s\S]*?)\n\}/);
  assert.ok(inputBlock, 'CreateBoardTaskInput not found in zeus service.ts');
  const zeusFields = [...inputBlock[1].matchAll(/^\s*(\w+)\??:/gm)].map((match) => match[1]);
  assert.deepEqual([...zeusFields].sort(), [...CARD_FIELDS].sort(), 'CARD_FIELDS drifted from zeus');

  const statusBlock = model.match(/export const BOARD_STATUSES = \[([\s\S]*?)\] as const/);
  assert.ok(statusBlock, 'BOARD_STATUSES not found in zeus model.ts');
  const zeusStatuses = [...statusBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(zeusStatuses, [...BOARD_STATUSES], 'BOARD_STATUSES drifted from zeus');

  const typeLine = model.match(/export type ParticipantType = ([^;]+);/);
  assert.ok(typeLine, 'ParticipantType not found in zeus model.ts');
  const zeusTypes = [...typeLine[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual([...zeusTypes].sort(), [...PARTICIPANT_TYPES].sort(), 'PARTICIPANT_TYPES drifted from zeus');
});
