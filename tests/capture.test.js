import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import {
  DESCRIPTION_LABELS_EN,
  buildDescription,
  boardUrl,
  initialRepo,
  isActiveTabDenied,
  isResumableCapture,
  readRepos,
  reposUrl,
  shotFileName,
  titleFor,
} from '../dist/capture.js';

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

test('isActiveTabDenied recognises the permission sentence and nothing else', () => {
  const denied =
    "Error: Either the '<all_urls>' or 'activeTab' permission is required.";
  assert.equal(isActiveTabDenied(denied), true);
  // Chrome also answers with the bare requirement when the user gesture is gone.
  assert.equal(isActiveTabDenied('This request requires the activeTab permission'), true);
  assert.equal(isActiveTabDenied('Cannot access a chrome:// URL'), false);
  assert.equal(isActiveTabDenied(''), false);
});

test('shotFileName survives an unparsable timestamp', () => {
  assert.equal(shotFileName('#a', 'not-a-date'), 'unknown-a.png');
});

test('buildDescription includes the screenshot path when one is given', () => {
  const body = buildDescription(fakeCapture(), '这里要分隔', 'bayjf', '/Users/me/Downloads/nudge/x.png');
  assert.match(body, /## 证据\n- 截图（只读，按此绝对路径直接打开看图，不要 cd 进去）：`\/Users\/me\/Downloads\/nudge\/x\.png`/);
  assert.match(body, /## 定位/);
});

test('buildDescription omits the screenshot section when the path is missing', () => {
  for (const value of [null, undefined, '']) {
    const body = buildDescription(fakeCapture(), 'note', 'bayjf', value);
    assert.equal(body.includes('## 证据'), false);
  }
});

test('buildDescription puts a repo label in the anchor block, not an absolute checkout path', () => {
  const body = buildDescription(fakeCapture(), '', '/Users/me/000mycodes/zeus');
  assert.match(body, /- 仓库：zeus/);
  assert.doesNotMatch(body, /\/Users\/me\/000mycodes\/zeus/);
});

test('buildDescription tells agents to stay in the zeus worktree', () => {
  const body = buildDescription(fakeCapture(), '', 'zeus');
  assert.match(body, /只修改 zeus 当前隔离 worktree/);
  // ND-39: the screenshot is a host path the agent *is* meant to open, so the
  // blanket "never touch a host path" rule had to be split into "everything
  // except this one read-only image".
  assert.match(body, /除「证据」里那张截图外，不要 cd 或改写任何宿主路径/);
  assert.doesNotMatch(body, /不要 cd 到本文出现的任何宿主路径/);
});

test('buildDescription asks the agent to commit so the reviewed run can merge back', () => {
  const zh = buildDescription(fakeCapture(), '', 'zeus');
  assert.match(zh, /git add -A && git commit/);
  assert.match(zh, /不要 push/);
  const en = buildDescription(fakeCapture(), '', 'zeus', null, DESCRIPTION_LABELS_EN);
  assert.match(en, /git add -A && git commit/);
  assert.match(en, /do not push/);
});

test('boardUrl targets the shell at /app and trims trailing slashes', () => {
  assert.equal(boardUrl('http://127.0.0.1:8790'), 'http://127.0.0.1:8790/app');
  assert.equal(boardUrl('http://127.0.0.1:8790///'), 'http://127.0.0.1:8790/app');
  assert.equal(boardUrl('  http://127.0.0.1:8790/  '), 'http://127.0.0.1:8790/app');
});

test('boardUrl falls back to the default base when the setting is blank', () => {
  assert.equal(boardUrl(''), 'http://127.0.0.1:8787/app');
  assert.equal(boardUrl('   '), 'http://127.0.0.1:8787/app');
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

test('buildDescription follows the chosen language', () => {
  const zh = buildDescription(fakeCapture(), '备注', 'zeus', '/tmp/x.png');
  assert.match(zh, /## 定位/);
  assert.match(zh, /- 元素：`#header-search-input`（input）/);

  const en = buildDescription(fakeCapture(), 'note', 'zeus', '/tmp/x.png', DESCRIPTION_LABELS_EN);
  assert.match(en, /## Where/);
  assert.match(en, /- Element: `#header-search-input` \(input\)/);
  assert.match(en, /## Evidence/);
  assert.equal(en.includes('定位'), false);
  assert.equal(en.includes('：'), false);
});

test('reposUrl points at the zeus allow-list and tolerates trailing slashes', () => {
  assert.equal(reposUrl('http://127.0.0.1:8792'), 'http://127.0.0.1:8792/api/v1/apollo/repos');
  assert.equal(reposUrl('http://127.0.0.1:8792///'), 'http://127.0.0.1:8792/api/v1/apollo/repos');
  assert.equal(reposUrl(''), 'http://127.0.0.1:8787/api/v1/apollo/repos');
});

async function withServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('readRepos sends the bearer and keeps non-existent paths', async () => {
  const seen = [];
  const body = JSON.stringify({
    repos: [
      { path: '/a/zeus', name: 'zeus', exists: true, branch: 'dev', head: 'abc', dirty: true, detail: '' },
      { path: '/gone', name: 'gone', exists: false, branch: null, head: null, dirty: null, detail: 'Path does not exist.' },
    ],
  });
  await withServer(
    (req, res) => {
      seen.push({ url: req.url, auth: req.headers.authorization });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(body);
    },
    async (base) => {
      const result = await readRepos(base, 'tok-1');
      assert.equal(result.ok, true);
      assert.equal(result.repos.length, 2);
      assert.equal(result.repos[1].exists, false);
    },
  );
  assert.deepEqual(seen, [{ url: '/api/v1/apollo/repos', auth: 'Bearer tok-1' }]);
});

test('readRepos reports a non-2xx without inventing a list', async () => {
  await withServer(
    (_req, res) => {
      res.writeHead(403, { 'content-type': 'application/json' });
      res.end('{"error":"unauthorized"}');
    },
    async (base) => {
      const result = await readRepos(base, 'tok-1');
      assert.equal(result.ok, false);
      assert.equal(result.code, 'http');
      assert.equal(result.status, 403);
      assert.equal(result.repos, undefined);
    },
  );
});

test('readRepos reports an unreachable host instead of an empty list', async () => {
  const result = await readRepos('http://127.0.0.1:1', 'tok-1');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'unreachable');
});

const repoRow = (path, exists = true) => ({
  path,
  name: path.split('/').at(-1),
  exists,
  branch: exists ? 'main' : null,
  head: exists ? 'abc1234' : null,
  dirty: exists ? false : null,
  detail: exists ? '' : 'Path does not exist.',
});

test('initialRepo honours the previous pick only while it is still offered', () => {
  const repos = [repoRow('/a/zeus'), repoRow('/b/gone', false)];
  assert.equal(initialRepo('/a/zeus', repos), '/a/zeus');
  assert.equal(initialRepo('  /a/zeus  ', repos), '/a/zeus');
  // Removed from the allow-list, or present but no longer on disk: no default.
  assert.equal(initialRepo('/b/gone', repos), '');
  assert.equal(initialRepo('/c/never', repos), '');
  assert.equal(initialRepo('', repos), '');
  assert.equal(initialRepo(undefined, repos), '');
});
