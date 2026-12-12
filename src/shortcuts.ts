/**
 * The shortcut cheat sheet, shared by the options page and the editor's `?`
 * sheet so the two can never drift.
 *
 * Rows are built at call time: the picker row shows the binding that is live
 * right now, and the modifier cap follows the host platform.
 */

import { modKey, t } from './i18n.js';

export type ShortcutScope = 'global' | 'picker' | 'card' | 'editor';

export type ShortcutRow = {
  scope: ShortcutScope;
  keys: string[];
  label: string;
  /** Only meaningful inside editor.html. */
  editorOnly?: boolean;
};

export type ShortcutSheetOptions = {
  /** Keep the rows that only apply to the annotate editor. */
  editor?: boolean;
};

export function shortcutRows(picker: string): ShortcutRow[] {
  const start = picker || t('shortcut_unbound');
  const mod = modKey();
  return [
    { scope: 'global', keys: [start], label: t('shortcut_start') },
    { scope: 'picker', keys: ['Esc'], label: t('shortcut_exit') },
    { scope: 'card', keys: [mod, '↵'], label: t('shortcut_file') },
    { scope: 'card', keys: ['Esc'], label: t('shortcut_close_card') },
    { scope: 'editor', keys: ['V', 'R', 'A', 'T'], label: t('shortcut_tools') },
    { scope: 'editor', keys: ['Delete'], label: t('shortcut_delete') },
    { scope: 'editor', keys: ['Esc'], label: t('shortcut_cancel') },
    { scope: 'editor', keys: ['↵'], label: t('shortcut_commit_text') },
    { scope: 'editor', keys: ['F'], label: t('shortcut_focus') },
    { scope: 'editor', keys: ['0'], label: t('shortcut_zoom') },
    { scope: 'editor', keys: ['↑', '↓', '↵', 'Esc'], label: t('shortcut_assignee') },
    { scope: 'editor', keys: ['?'], label: t('shortcut_help'), editorOnly: true },
  ];
}

/**
 * Fill `root` with the grouped rows.
 *
 * Everything is set through textContent and created nodes: the sheet carries no
 * markup from translations, and the key caps stay separate elements so a
 * three-key chord does not read as one blob.
 */
export function renderShortcutSheet(
  root: HTMLElement,
  picker: string,
  options: ShortcutSheetOptions = {},
): void {
  root.textContent = '';
  const rows = shortcutRows(picker).filter((row) => options.editor || !row.editorOnly);

  let scope: ShortcutScope | null = null;
  let group: HTMLElement | null = null;

  for (const row of rows) {
    if (row.scope !== scope) {
      scope = row.scope;
      group = document.createElement('section');
      group.className = 'sc-group';
      const heading = document.createElement('div');
      heading.className = 'sc-scope';
      heading.textContent = t(`shortcut_scope_${row.scope}`);
      group.append(heading);
      root.append(group);
    }

    const line = document.createElement('div');
    line.className = 'sc-row';

    const label = document.createElement('span');
    label.className = 'sc-label';
    label.textContent = row.label;

    const keys = document.createElement('span');
    keys.className = 'sc-keys';
    for (const key of row.keys) {
      const cap = document.createElement('kbd');
      cap.textContent = key;
      keys.append(cap);
    }

    line.append(label, keys);
    group?.append(line);
  }
}
