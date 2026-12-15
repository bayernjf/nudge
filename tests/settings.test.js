import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULTS, migrateLegacyZeusBaseUrl } from '../dist/capture.js';

/**
 * `loadSettings` talks to `chrome.storage.local`; these tests install the
 * smallest stub that behaves like it, so the migration path can be exercised
 * without a browser.
 */
function withChrome(initial) {
  const store = structuredClone(initial);
  globalThis.chrome = {
    storage: {
      local: {
        get: async (keys) => {
          const out = {};
          for (const key of keys) if (key in store) out[key] = structuredClone(store[key]);
          return out;
        },
        set: async (patch) => {
          for (const [key, value] of Object.entries(patch)) store[key] = structuredClone(value);
        },
      },
    },
  };
  return store;
}

test('loopback 8790 is rewritten to the current default port', () => {
  assert.equal(migrateLegacyZeusBaseUrl('http://127.0.0.1:8790'), 'http://127.0.0.1:8787');
  assert.equal(migrateLegacyZeusBaseUrl('http://localhost:8790'), 'http://localhost:8787');
  assert.equal(migrateLegacyZeusBaseUrl('http://127.0.0.1:8790/'), 'http://127.0.0.1:8787');
});

test('a path under the old port survives the rewrite', () => {
  assert.equal(migrateLegacyZeusBaseUrl('http://127.0.0.1:8790/zeus'), 'http://127.0.0.1:8787/zeus');
});

test('current port, other ports and remote hosts are left alone', () => {
  assert.equal(migrateLegacyZeusBaseUrl('http://127.0.0.1:8787'), null);
  assert.equal(migrateLegacyZeusBaseUrl('http://127.0.0.1:8790'.replace('8790', '8791')), null);
  // 8790 on another machine is not ours to reinterpret.
  assert.equal(migrateLegacyZeusBaseUrl('http://192.168.1.5:8790'), null);
  assert.equal(migrateLegacyZeusBaseUrl('https://zeus.example.com'), null);
  assert.equal(migrateLegacyZeusBaseUrl('not a url'), null);
});

test('loadSettings migrates a stale stored value and writes it back once', async () => {
  const store = withChrome({ 'nudge.settings': { zeusBaseUrl: 'http://127.0.0.1:8790', zeusToken: 'tok' } });
  const { loadSettings } = await import('../dist/capture.js');

  const first = await loadSettings();
  assert.equal(first.zeusBaseUrl, 'http://127.0.0.1:8787');
  assert.equal(first.zeusToken, 'tok');
  assert.equal(store['nudge.settings'].zeusBaseUrl, 'http://127.0.0.1:8787');

  const second = await loadSettings();
  assert.equal(second.zeusBaseUrl, 'http://127.0.0.1:8787');
});

test('loadSettings leaves a fresh install on the defaults', async () => {
  const store = withChrome({});
  const { loadSettings } = await import('../dist/capture.js');

  const settings = await loadSettings();
  assert.equal(settings.zeusBaseUrl, DEFAULTS.zeusBaseUrl);
  assert.equal(store['nudge.settings'], undefined);
});