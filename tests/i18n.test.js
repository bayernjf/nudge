import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

/**
 * Guards the two locale bundles against drift.
 *
 * Chrome silently renders the key name when a message is missing, so a typo in
 * a `t('...')` call looks like UI text in the wrong language — not an error.
 * These tests turn that into a build failure.
 */

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const localePath = (locale) => join(repoRoot, 'src', '_locales', locale, 'messages.json');
const en = JSON.parse(readFileSync(localePath('en'), 'utf8'));
const zh = JSON.parse(readFileSync(localePath('zh_CN'), 'utf8'));

const placeholders = (message) => (message.match(/\$\d/g) ?? []).sort().join(',');

test('en and zh_CN carry the same keys in the same order', () => {
  assert.deepEqual(Object.keys(zh), Object.keys(en));
});

test('every translated message keeps the placeholders of the English source', () => {
  for (const key of Object.keys(en)) {
    assert.equal(
      placeholders(zh[key].message),
      placeholders(en[key].message),
      `placeholder mismatch in ${key}`,
    );
  }
});

test('every message has a non-empty body', () => {
  for (const [locale, bundle] of [['en', en], ['zh_CN', zh]]) {
    for (const [key, entry] of Object.entries(bundle)) {
      assert.equal(typeof entry.message, 'string', `${locale}/${key} is not a string`);
      assert.ok(entry.message.trim().length > 0, `${locale}/${key} is empty`);
    }
  }
});

test('every t() key used in src exists in the bundles', () => {
  const files = readdirSync(join(repoRoot, 'src')).filter((name) => name.endsWith('.ts'));
  const missing = [];
  for (const file of files) {
    const source = readFileSync(join(repoRoot, 'src', file), 'utf8');
    for (const match of source.matchAll(/\bt\(\s*['"]([a-z0-9_]+)['"]/g)) {
      const key = match[1];
      if (!(key in en)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the shortcut sheet scopes are all translated', () => {
  for (const scope of ['global', 'picker', 'card', 'editor']) {
    assert.ok(en[`shortcut_scope_${scope}`], `missing en shortcut_scope_${scope}`);
    assert.ok(zh[`shortcut_scope_${scope}`], `missing zh shortcut_scope_${scope}`);
  }
});

test('manifest __MSG_ keys resolve in both bundles', () => {
  const manifest = readFileSync(join(repoRoot, 'src', 'manifest.json'), 'utf8');
  for (const match of manifest.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) {
    const key = match[1];
    assert.ok(en[key], `manifest key missing in en: ${key}`);
    assert.ok(zh[key], `manifest key missing in zh_CN: ${key}`);
  }
});
