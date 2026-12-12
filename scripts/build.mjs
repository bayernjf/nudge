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
