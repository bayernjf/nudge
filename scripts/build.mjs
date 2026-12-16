/*
 * Copies the static extension assets and inlines the shared assignee combobox
 * styles into both hosts. The project keeps tsc-only builds (no bundler), so the
 * single source of truth is textually substituted at build time instead of being
 * imported twice.
 */
import { cp, readFile, writeFile } from 'node:fs/promises';

const STATIC = [
  '_locales',
  'icons',
  'manifest.json',
  'popup.html',
  'popup.css',
  'editor.html',
  'editor.css',
  'injected-main.js',
  'content-boot.js',
];

const MARKER = '/* @@ASSIGNEE_COMBO@@ */';
const TARGETS = ['dist/content.js', 'dist/editor.css'];

for (const entry of STATIC) {
  await cp(`src/${entry}`, `dist/${entry}`, { recursive: true });
}

const combo = await readFile('src/assignee-combo.css', 'utf8');

for (const target of TARGETS) {
  const source = await readFile(target, 'utf8');
  if (!source.includes(MARKER)) {
    throw new Error(`${target} is missing the assignee combobox marker`);
  }
  await writeFile(target, source.replace(MARKER, combo.trimEnd()));
}

// A page that stayed open across an extension reload keeps its module map:
// the same `content.js` URL would resolve to the old module instance (and an
// invalidated `chrome.runtime`). Stamp each build so the boot shim imports a
// fresh URL and its relative `assignee-combo.js` import follows the same stamp.
const buildId = Date.now().toString(36);
const contentTarget = 'dist/content.js';
const contentSource = await readFile(contentTarget, 'utf8');
const comboImport = "from './assignee-combo.js'";
if (!contentSource.includes(comboImport)) {
  throw new Error(`${contentTarget} is missing the assignee-combo import`);
}
await writeFile(
  contentTarget,
  contentSource.replace(comboImport, `from './assignee-combo.js?v=${buildId}'`),
);

const bootTarget = 'dist/content-boot.js';
const bootSource = await readFile(bootTarget, 'utf8');
const bootImport = "chrome.runtime.getURL('content.js')";
if (!bootSource.includes(bootImport)) {
  throw new Error(`${bootTarget} is missing the content.js import`);
}
await writeFile(
  bootTarget,
  bootSource.replace(bootImport, `${bootImport} + '?v=${buildId}'`),
);
