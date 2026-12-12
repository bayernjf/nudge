/**
 * Tiny wrapper over chrome.i18n for the extension pages and the worker.
 *
 * `content.ts` cannot import this: it is injected as a plain script with no
 * module loader (see AGENTS.md), so it carries its own copy of `t()`.
 */

export function t(key: string, subs?: string[]): string {
  const message = chrome.i18n.getMessage(key, subs);
  return message || key;
}

/** The real shortcut bound to `start-picker`, or '' when the user unbound it. */
export async function pickerShortcut(): Promise<string> {
  try {
    const commands = await chrome.commands.getAll();
    const command = commands.find((entry) => entry.name === 'start-picker');
    return command?.shortcut ?? '';
  } catch {
    return '';
  }
}

/** `⌘` on macOS, `Ctrl` elsewhere — the editor accepts either meta or ctrl. */
export function modKey(): string {
  return /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';
}

type TextMode = 'title' | 'placeholder' | 'aria-label' | 'alt';

/**
 * Translate every `data-i18n*` node under `root`.
 *
 * Static markup cannot call chrome.i18n, so the pages declare keys in
 * attributes and this pass fills them in before first paint of the content.
 */
export function applyI18n(root: ParentNode = document): void {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-i18n]'));
  for (const node of nodes) {
    const key = node.dataset.i18n;
    if (key) node.textContent = t(key);
  }

  const modes: TextMode[] = ['title', 'placeholder', 'aria-label', 'alt'];
  for (const mode of modes) {
    const attribute = mode === 'aria-label' ? 'data-i18n-aria-label' : `data-i18n-${mode}`;
    for (const node of Array.from(root.querySelectorAll<HTMLElement>(`[${attribute}]`))) {
      const key = node.getAttribute(attribute);
      if (!key) continue;
      if (mode === 'aria-label') node.setAttribute('aria-label', t(key));
      else node.setAttribute(mode, t(key));
    }
  }

  const lang = chrome.i18n.getUILanguage();
  document.documentElement.lang = lang;
  const titleKey = document.documentElement.dataset.i18nTitle;
  if (titleKey) document.title = t(titleKey);
}
