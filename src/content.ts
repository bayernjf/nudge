/**
 * nudge content script.
 *
 * Self-contained on purpose: MV3 injected scripts are classic scripts, so an
 * `import` at the top of this file would fail at injection time. Everything the
 * picker needs lives here; the exported pure helpers are re-imported by the
 * test suite from `dist/content.js` (ESM) and never touch `document` at module
 * scope, so importing them in Node is safe.
 */

/**
 * chrome.i18n wrapper. This file cannot import `i18n.ts`: MV3 injected scripts
 * are classic scripts, so the helper is duplicated here by necessity.
 */
function t(key: string, subs?: string[]): string {
  try {
    return chrome.i18n.getMessage(key, subs) || key;
  } catch {
    return key;
  }
}

/** The live picker shortcut. Content scripts have no chrome.commands. */
async function pickerShortcut(): Promise<string> {
  try {
    const reply = (await chrome.runtime.sendMessage({ type: 'nudge.get-shortcut' })) as
      | { shortcut?: string }
      | undefined;
    return reply?.shortcut ?? '';
  } catch {
    return '';
  }
}

export interface Anchor {
  selector: string;
  tag: string;
  text: string;
  attrs: Record<string, string>;
  rect: { x: number; y: number; width: number; height: number };
  styles: Record<string, string>;
  component: ComponentInfo | null;
}

export interface ComponentInfo {
  stack: string[];
  source: { fileName: string; lineNumber: number } | null;
}

const STABLE_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy', 'data-e2e'] as const;
const KEPT_ATTRS = ['id', 'name', 'role', 'type', 'aria-label', 'placeholder', 'href', 'data-testid'] as const;
const STYLE_PROPS = [
  'display',
  'padding',
  'margin',
  'gap',
  'width',
  'height',
  'font-size',
  'font-weight',
  'line-height',
  'color',
  'background-color',
  'border-radius',
  'border',
  'box-shadow',
] as const;
const MAX_PATH_DEPTH = 6;
const MAX_TEXT = 160;

/** React keys (`:r1a:`), UUIDs and long digit runs are regenerated every render. */
export function isStableId(id: string): boolean {
  if (!id || id.length > 80) return false;
  if (/^:r[0-9a-z]+:$/i.test(id)) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(id)) return false;
  if (/\d{4,}/.test(id)) return false;
  if (/^(?:ember|react|mui|radix|headlessui)-?\d+/i.test(id)) return false;
  // Component libraries mint ids like `react-select-3-input` or `radix-:r1:`:
  // a library prefix plus an instance number is regenerated, not authored.
  if (/^(?:react|radix|headlessui|rc|ant|el|chakra|mui)-/i.test(id) && /\d/.test(id)) return false;
  return true;
}

export function cssEscapeAttr(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function keptAttrs(el: Element): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of KEPT_ATTRS) {
    const value = el.getAttribute(name);
    if (value) out[name] = value;
  }
  return out;
}

/** `div` or `div:nth-of-type(2)` depending on same-tag siblings. */
export function segmentFor(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (!parent) return tag;
  const sameTag = Array.from(parent.children).filter((child) => child.tagName === el.tagName);
  if (sameTag.length <= 1) return tag;
  return `${tag}:nth-of-type(${sameTag.indexOf(el) + 1})`;
}

function stableAttrSelector(el: Element): string | null {
  for (const attr of STABLE_ATTRS) {
    const value = el.getAttribute(attr);
    if (value) return `[${attr}="${cssEscapeAttr(value)}"]`;
  }
  return null;
}

/** Build the most stable selector available for `el`. */
export function buildSelector(el: Element): string {
  const direct = stableAttrSelector(el);
  if (direct) return direct;
  if (el.id && isStableId(el.id)) return `#${CSS.escape(el.id)}`;

  let ancestor = el.parentElement;
  let depth = 0;
  while (ancestor && depth < MAX_PATH_DEPTH) {
    const anchor =
      stableAttrSelector(ancestor) ?? (ancestor.id && isStableId(ancestor.id) ? `#${CSS.escape(ancestor.id)}` : null);
    if (anchor) {
      const parts: string[] = [];
      let current: Element | null = el;
      while (current && current !== ancestor) {
        parts.unshift(segmentFor(current));
        current = current.parentElement;
      }
      return parts.length ? `${anchor} > ${parts.join(' > ')}` : anchor;
    }
    ancestor = ancestor.parentElement;
    depth += 1;
  }

  const parts: string[] = [];
  let current: Element | null = el;
  let guard = 0;
  while (current && current !== document.body && guard < 12) {
    parts.unshift(segmentFor(current));
    current = current.parentElement;
    guard += 1;
  }
  return parts.length ? `body > ${parts.join(' > ')}` : 'body';
}

function readStyles(el: Element): Record<string, string> {
  const computed = getComputedStyle(el);
  const out: Record<string, string> = {};
  for (const prop of STYLE_PROPS) {
    const value = computed.getPropertyValue(prop);
    if (value) out[prop] = value;
  }
  return out;
}

function readText(el: Element): string {
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

/** Ask the MAIN-world probe for the React component stack. Resolves null on timeout. */
function requestComponentInfo(selector: string): Promise<ComponentInfo | null> {
  return new Promise((resolve) => {
    const requestId = `nudge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve(null);
    }, 250);

    function onMessage(event: MessageEvent): void {
      const data = event.data as { __nudge?: string; requestId?: string; info?: ComponentInfo | null } | null;
      if (!data || data.__nudge !== 'component-info' || data.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(data.info ?? null);
    }

    window.addEventListener('message', onMessage);
    window.postMessage({ __nudge: 'request', requestId, selector }, '*');
  });
}

function pageContext(): {
  url: string;
  title: string;
  viewport: { width: number; height: number };
  dpr: number;
  theme: 'light' | 'dark' | 'unknown';
} {
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  return {
    url: location.href,
    title: document.title,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    dpr: window.devicePixelRatio,
    theme: typeof matchMedia === 'function' ? (dark ? 'dark' : 'light') : 'unknown',
  };
}

interface OverlayNodes {
  root: HTMLDivElement;
  box: HTMLDivElement;
  label: HTMLDivElement;
  line: HTMLDivElement;
  exit: HTMLButtonElement;
  toast: HTMLDivElement;
}

/**
 * Picker chrome that stays out of the page's way:
 *   - a 2px top rail signals the mode without covering any content;
 *   - a DevTools-style tag follows the hovered element;
 *   - a corner button exits without the keyboard;
 *   - the shortcut toast is shown once per install.
 */
function mountOverlay(): OverlayNodes {
  const root = document.createElement('div');
  root.id = '__nudge_root';
  root.setAttribute('style', 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;');

  const line = document.createElement('div');
  line.setAttribute(
    'style',
    'all:initial;position:fixed;top:0;left:0;right:0;height:2px;pointer-events:none;' +
      'background:linear-gradient(90deg,rgba(59,130,246,0),#3b82f6 20%,#60a5fa 50%,#3b82f6 80%,rgba(59,130,246,0));' +
      'opacity:.9;',
  );

  const box = document.createElement('div');
  box.setAttribute(
    'style',
    'all:initial;position:fixed;border:2px solid #2f6feb;background:rgba(47,111,235,0.12);' +
      'border-radius:3px;pointer-events:none;transition:all 60ms linear;',
  );

  const label = document.createElement('div');
  label.setAttribute(
    'style',
    'all:initial;position:fixed;display:none;max-width:340px;overflow:hidden;text-overflow:ellipsis;' +
      'white-space:nowrap;background:rgba(15,23,42,.95);color:#93c5fd;border:1px solid rgba(59,130,246,.35);' +
      'border-radius:6px;padding:2px 7px;pointer-events:none;' +
      'font:10px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;',
  );

  const exit = document.createElement('button');
  exit.type = 'button';
  exit.title = t('picker_exit_title');
  exit.textContent = '✕';
  exit.setAttribute(
    'style',
    'all:initial;position:fixed;right:18px;top:18px;width:38px;height:38px;border-radius:99px;' +
      'display:flex;align-items:center;justify-content:center;cursor:pointer;pointer-events:auto;' +
      'background:rgba(15,23,42,.72);color:#e2e8f0;border:1px solid rgba(148,163,184,.3);' +
      'box-shadow:0 6px 20px rgba(2,6,23,.35);backdrop-filter:blur(8px);' +
      'font:14px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;',
  );

  const toast = document.createElement('div');
  toast.setAttribute(
    'style',
    'all:initial;position:fixed;left:50%;bottom:72px;transform:translateX(-50%);display:none;' +
      'align-items:center;background:rgba(15,23,42,.94);color:#f8fafc;padding:8px 14px;border-radius:999px;' +
      'box-shadow:0 10px 30px rgba(2,6,23,.3),0 0 0 1px rgba(148,163,184,.14) inset;pointer-events:none;' +
      'font:12px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;' +
      'opacity:1;transition:opacity .35s ease;',
  );

  const style = document.createElement('style');
  style.textContent = '#__nudge_root button:hover{background:rgba(30,41,59,.95)!important;}';

  root.append(style, line, box, label, exit, toast);
  document.documentElement.append(root);
  return { root, box, label, line, exit, toast };
}

/** First-run shortcut hint; `nudge.hintSeen` keeps later picks quiet. */
async function showHintOnce(toast: HTMLDivElement): Promise<void> {
  try {
    const stored = (await chrome.storage.local.get(['nudge.hintSeen'])) as Record<string, unknown>;
    if (stored['nudge.hintSeen']) return;
    await chrome.storage.local.set({ 'nudge.hintSeen': true });
  } catch {
    // Storage unavailable: show it this once and move on.
  }
  const shortcut = await pickerShortcut();
  toast.textContent = shortcut ? t('picker_toast_key', [shortcut]) : t('picker_toast');
  toast.style.display = 'flex';
  window.setTimeout(() => {
    toast.style.opacity = '0';
    window.setTimeout(() => {
      toast.style.display = 'none';
    }, 400);
  }, 4200);
}

function unhover(nodes: OverlayNodes): void {
  nodes.box.style.width = '0px';
  nodes.box.style.height = '0px';
  nodes.label.style.display = 'none';
}

function highlight(nodes: OverlayNodes, el: Element): void {
  const rect = el.getBoundingClientRect();
  nodes.box.style.left = `${rect.left}px`;
  nodes.box.style.top = `${rect.top}px`;
  nodes.box.style.width = `${rect.width}px`;
  nodes.box.style.height = `${rect.height}px`;

  const tag = el.tagName.toLowerCase();
  const id = el.id && !/:|\s/.test(el.id) ? `#${el.id}` : '';
  nodes.label.textContent = `${tag}${id} · ${Math.round(rect.width)}×${Math.round(rect.height)}`;
  nodes.label.style.display = 'block';
  nodes.label.style.left = `${Math.max(2, rect.left)}px`;
  nodes.label.style.top = rect.top > 24 ? `${rect.top - 24}px` : `${rect.top + 2}px`;
}

/** Entry point, called by the classic-script boot shim. */
export function start(): void {
  if (document.getElementById('__nudge_root')) return;
  // A card may survive from the previous pick; entering the picker again means
  // the user chose "重选", so drop it instead of stacking overlays.
  document.getElementById('__nudge_card')?.remove();
  cardHost = null;

  const nodes = mountOverlay();
  // Crosshair is the zero-pixel mode signal; restore whatever the page had.
  const previousCursor = document.documentElement.style.cursor;
  document.documentElement.style.cursor = 'crosshair';
  let current: Element | null = null;
  let finished = false;

  function detach(): void {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('keydown', onKey, true);
  }

  function cleanup(): void {
    if (finished) return;
    finished = true;
    detach();
    document.documentElement.style.cursor = previousCursor;
    nodes.root.remove();
  }

  nodes.exit.addEventListener('click', () => cleanup());

  function onMove(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (!target || target.closest('#__nudge_root')) return;
    if (target === current) return;
    current = target;
    highlight(nodes, target);
  }

  async function onClick(event: MouseEvent): Promise<void> {
    const target = event.target as Element | null;
    if (!target || finished) return;
    // Chrome of our own overlay (the exit dot) is not a pick target: let the
    // click reach its own handler instead of swallowing it here.
    if (target.closest('#__nudge_root')) return;

    event.preventDefault();
    event.stopPropagation();

    // Stop picking and hide the whole overlay before captureVisibleTab.
    // `display:none`, not `visibility:hidden`: every child resets itself with
    // `all:initial`, which turns visibility back on and let the old hint pill
    // leak into screenshots.
    detach();
    nodes.box.style.width = '0px';
    nodes.box.style.height = '0px';
    nodes.label.style.display = 'none';
    nodes.root.style.display = 'none';

    const selector = buildSelector(target);
    const component = await requestComponentInfo(selector);
    const rect = target.getBoundingClientRect();
    const anchor: Anchor = {
      selector,
      tag: target.tagName.toLowerCase(),
      text: readText(target),
      attrs: keptAttrs(target),
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
      styles: readStyles(target),
      component,
    };
    const page = pageContext();

    // The service worker owns the screenshot: captureVisibleTab is not
    // available to a content script, so it assembles and persists the capture.
    let shot: string | null = null;
    let failure = '';
    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'nudge.capture',
        payload: { anchor, page },
      })) as
        | { ok?: boolean; capture?: { screenshot?: string | null }; warning?: string; error?: string }
        | undefined;
      shot = response?.capture?.screenshot ?? null;
      if (!response?.ok) failure = response?.error ?? t('card_capture_failed');
      else if (response?.warning) failure = response.warning;
    } catch (error) {
      failure = String(error);
    }

    cleanup();

    // Opt-out of the in-page card: some users prefer the full editor every
    // time (pixel annotations, long acceptance notes).
    let autoOpenEditor = false;
    try {
      const stored = (await chrome.storage.local.get(['nudge.settings'])) as Record<string, unknown>;
      const settings = stored['nudge.settings'] as { autoOpenEditor?: boolean } | undefined;
      autoOpenEditor = Boolean(settings?.autoOpenEditor);
    } catch {
      // Fall through to the card; storage being unavailable is not fatal.
    }
    if (autoOpenEditor) {
      try {
        await chrome.runtime.sendMessage({ type: 'nudge.open-editor' });
      } catch {
        // Nothing to recover: the capture is already saved and reachable from
        // the options page.
      }
      return;
    }

    mountCard({ anchor, page, shot, failure });
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // The picker must own Esc while it is up: the page below usually binds
      // Esc to close its own dialog/drawer, and that must not fire behind us.
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      cleanup();
    }
  }

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  // Window capture runs before anything the page registers on document or
  // deeper, so the page never sees the Esc that exits the picker.
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', () => unhover(nodes), { once: true });
  void showHintOnce(nodes.toast);
}

/* ------------------------------------------------------------------ *
 * In-page annotation card (shadow DOM)
 *
 * The card covers the fast path: note, acceptance, assignee, submit. It never
 * draws on the screenshot — pixel annotations still belong to editor.html,
 * which stays one click away for the cases that need them.
 * ------------------------------------------------------------------ */

interface Participant {
  type: string;
  id: string;
  name: string;
}

interface Draft {
  url: string;
  selector: string;
  note: string;
  acceptance: string;
}

const draft: Draft = { url: '', selector: '', note: '', acceptance: '' };
let cardHost: HTMLElement | null = null;

const CARD_CSS = `
:host { all: initial; display: block; }
* { box-sizing: border-box; }
.card {
  width: 360px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 48px);
  background: rgba(15, 23, 42, .97);
  color: #e2e8f0;
  border: 1px solid rgba(148, 163, 184, .22);
  border-radius: 16px;
  box-shadow: 0 24px 60px -18px rgba(2, 6, 23, .65), 0 0 0 1px rgba(255, 255, 255, .04) inset;
  font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  overflow-x: hidden;
  overflow-y: auto;
  animation: nudge-enter .18s ease-out;
}
.card::-webkit-scrollbar { width: 8px; }
.card::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, .28); border-radius: 99px; }
.card::-webkit-scrollbar-track { background: transparent; }
@keyframes nudge-enter {
  from { opacity: 0; transform: translateY(-8px) scale(.985); }
  to { opacity: 1; transform: none; }
}
.head { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px 8px; }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 12px; letter-spacing: .02em; color: #f8fafc; }
.dot { width: 7px; height: 7px; border-radius: 99px; background: #60a5fa; box-shadow: 0 0 0 3px rgba(96, 165, 250, .16); }
.close {
  appearance: none; background: transparent; border: 0; color: #94a3b8; font-size: 14px; line-height: 1;
  cursor: pointer; padding: 4px 6px; border-radius: 8px;
}
.close:hover { background: rgba(148, 163, 184, .14); color: #f8fafc; }
.target { display: flex; gap: 8px; align-items: center; padding: 0 14px 10px; }
.selector {
  flex: 1; min-width: 0; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #93c5fd; background: rgba(59, 130, 246, .1); border: 1px solid rgba(59, 130, 246, .18);
  border-radius: 8px; padding: 5px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.tag {
  flex: none; font: 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #cbd5e1;
  background: rgba(148, 163, 184, .14); padding: 4px 6px; border-radius: 6px;
  text-transform: uppercase; letter-spacing: .04em;
}
.shot-wrap { padding: 0 14px 10px; }
.shot {
  display: block; width: 100%; height: 118px; object-fit: contain; object-position: center;
  border-radius: 10px; border: 1px solid rgba(148, 163, 184, .18);
  background: linear-gradient(180deg, rgba(30, 41, 59, .9), rgba(15, 23, 42, .9));
}
.field { display: block; padding: 0 14px 10px; }
.field > span { display: block; font-size: 11px; color: #94a3b8; margin-bottom: 5px; letter-spacing: .02em; }
textarea {
  display: block; width: 100%; border: 1px solid rgba(148, 163, 184, .22); background: rgba(2, 6, 23, .55);
  color: #e2e8f0; border-radius: 9px; padding: 8px 10px;
  font: 12.5px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  outline: none; resize: vertical;
}
textarea:focus { border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, .18); }
textarea::placeholder { color: #64748b; }
.assignee { position: relative; }
.assignee-btn {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%;
  border: 1px solid rgba(148, 163, 184, .22); background: rgba(2, 6, 23, .55);
  color: #e2e8f0; border-radius: 9px; padding: 8px 10px;
  font: 12.5px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  text-align: left; cursor: pointer;
}
.assignee-btn:hover { border-color: rgba(148, 163, 184, .38); }
.assignee-btn:focus-visible { border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, .18); outline: none; }
.assignee-btn[aria-expanded="true"] { border-color: #3b82f6; }
.assignee-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.assignee-caret { flex: none; color: #64748b; font-size: 9px; }
.assignee-menu {
  position: fixed; z-index: 2147483647; display: flex; flex-direction: column; gap: 6px;
  padding: 8px; border-radius: 10px; border: 1px solid rgba(148, 163, 184, .24);
  background: #0b0e13; box-shadow: 0 18px 40px rgba(0, 0, 0, .55);
}
.assignee-menu[hidden] { display: none !important; }
.assignee-search {
  flex: 0 0 auto; width: 100%; border: 1px solid rgba(148, 163, 184, .22); background: rgba(2, 6, 23, .75);
  color: #e2e8f0; border-radius: 7px; padding: 6px 9px;
  font: 11.5px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; outline: none;
}
.assignee-search:focus { border-color: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, .18); }
.assignee-search::placeholder { color: #64748b; }
.assignee-list { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; min-height: 0; }
.assignee-list::-webkit-scrollbar { width: 8px; }
.assignee-list::-webkit-scrollbar-track { background: transparent; }
.assignee-list::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, .28); border-radius: 99px; }
.assignee-list::-webkit-scrollbar-thumb:hover { background: rgba(148, 163, 184, .45); }
.assignee-option {
  display: flex; align-items: center; gap: 6px; width: 100%; min-height: 30px; padding: 7px 8px;
  border: 0; border-radius: 7px; background: transparent; color: #cbd5e1;
  font: 11.5px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  text-align: left; cursor: pointer;
}
.assignee-option:hover, .assignee-option.active { background: rgba(148, 163, 184, .12); color: #f8fafc; }
.assignee-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.assignee-option[aria-selected="true"] { color: #f8fafc; }
.assignee-mark { flex: none; width: 12px; color: #60a5fa; visibility: hidden; }
.assignee-option[aria-selected="true"] .assignee-mark { visibility: visible; }
.assignee-empty { padding: 6px 8px; font-size: 11px; color: #64748b; }
.assignee-hint { display: block; font-style: normal; font-size: 10.5px; color: #64748b; margin-top: 4px; }
.actions { display: flex; align-items: stretch; gap: 8px; padding: 2px 14px 12px; }
.actions button { flex: 1 1 0; min-width: 0; white-space: nowrap; text-align: center; }
button.primary, button.ghost {
  font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  border-radius: 9px; padding: 9px 12px; cursor: pointer; border: 1px solid transparent;
  transition: background .15s ease, transform .1s ease;
}
button.primary { background: #2563eb; color: #fff; }
button.primary:hover { background: #1d4ed8; }
button.ghost { background: transparent; color: #cbd5e1; border-color: rgba(148, 163, 184, .24); }
button.ghost:hover { background: rgba(148, 163, 184, .12); }
button:active { transform: translateY(1px); }
button[disabled] { opacity: .55; cursor: default; }
.status { padding: 0 14px; font-size: 11.5px; color: #94a3b8; word-break: break-word; }
.status:not(:empty) { padding-bottom: 10px; }
.status[data-state="ok"] { color: #34d399; }
.status[data-state="err"] { color: #f87171; }
.kbd { padding: 0 14px 12px; font-size: 10.5px; color: #475569; }
`;

interface CardInput {
  anchor: Anchor;
  page: ReturnType<typeof pageContext>;
  shot: string | null;
  failure: string;
}

function setCardStatus(node: HTMLElement, text: string, state: 'idle' | 'ok' | 'err' = 'idle'): void {
  node.textContent = text;
  node.dataset.state = state;
}

function mountCard(input: CardInput): void {
  if (cardHost) cardHost.remove();

  const host = document.createElement('div');
  host.id = '__nudge_card';
  host.setAttribute('style', 'all:initial;display:block;position:fixed;right:24px;top:24px;z-index:2147483647;');
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = CARD_CSS;

  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', t('card_aria'));
  // Static template only: every capture value is written via textContent below.
  card.innerHTML = `
    <div class="head">
      <span class="brand"><span class="dot"></span>nudge</span>
      <button class="close" type="button" aria-label="${t('card_close')}">✕</button>
    </div>
    <div class="target"><code class="selector"></code><span class="tag"></span></div>
    <div class="shot-wrap"><img class="shot" alt="${t('card_shot_alt')}" /></div>
    <label class="field"><span>${t('card_note')}</span><textarea class="note" rows="2" placeholder="${t('card_note_ph')}"></textarea></label>
    <label class="field"><span>${t('card_accept')}</span><textarea class="acceptance" rows="2" placeholder="${t('card_accept_ph')}"></textarea></label>
    <div class="field"><span>${t('card_assignee')}</span>
      <div class="assignee">
        <button class="assignee-btn" type="button" aria-haspopup="listbox" aria-expanded="false">
          <span class="assignee-value">${t('card_unassigned')}</span><span class="assignee-caret">▾</span>
        </button>
        <div class="assignee-menu" hidden>
          <input class="assignee-search" type="text" placeholder="${t('card_search_ph')}" autocomplete="off" spellcheck="false" />
          <div class="assignee-list" role="listbox" aria-label="${t('card_assignee')}"></div>
        </div>
      </div>
      <em class="assignee-hint"></em>
    </div>
    <div class="actions">
      <button class="primary file" type="button">${t('card_file')}</button>
      <button class="ghost editor" type="button" title="${t('card_annotate_title')}">${t('card_annotate')}</button>
      <button class="ghost again" type="button">${t('card_again')}</button>
    </div>
    <div class="status" role="status"></div>
    <div class="kbd">${t('card_kbd_hint')}</div>
  `;

  shadow.append(style, card);
  document.documentElement.append(host);
  cardHost = host;

  const query = <T extends Element>(selector: string): T => card.querySelector(selector) as T;
  const selectorEl = query<HTMLElement>('.selector');
  const tagEl = query<HTMLElement>('.tag');
  const shotWrap = query<HTMLDivElement>('.shot-wrap');
  const shotEl = query<HTMLImageElement>('.shot');
  const noteEl = query<HTMLTextAreaElement>('.note');
  const acceptanceEl = query<HTMLTextAreaElement>('.acceptance');
  const assigneeBtn = query<HTMLButtonElement>('.assignee-btn');
  const assigneeValue = query<HTMLElement>('.assignee-value');
  const assigneeMenu = query<HTMLDivElement>('.assignee-menu');
  const assigneeSearch = query<HTMLInputElement>('.assignee-search');
  const assigneeList = query<HTMLDivElement>('.assignee-list');
  const assigneeHint = query<HTMLElement>('.assignee-hint');
  const fileBtn = query<HTMLButtonElement>('.file');
  const editorBtn = query<HTMLButtonElement>('.editor');
  const againBtn = query<HTMLButtonElement>('.again');
  const closeBtn = query<HTMLButtonElement>('.close');
  const statusEl = query<HTMLDivElement>('.status');

  selectorEl.textContent = input.anchor.selector;
  selectorEl.title = input.anchor.selector;
  tagEl.textContent = input.anchor.tag;

  if (input.shot) {
    shotEl.src = input.shot;
  } else {
    shotWrap.remove();
  }
  if (input.failure) setCardStatus(statusEl, t('card_shot_failed', [input.failure]), 'err');

  // Restore an unsent draft only for the same element on the same page.
  if (draft.url === location.href && draft.selector === input.anchor.selector) {
    noteEl.value = draft.note;
    acceptanceEl.value = draft.acceptance;
    if (draft.note.trim() || draft.acceptance.trim()) {
      setCardStatus(statusEl, t('card_draft_restored'));
    }
  }

  let participants: Participant[] = [];
  let visible: Participant[] = [];
  let picked: Participant | null = null;
  let activeOption = 0;
  let filed = false;
  let busy = false;

  const labelOf = (participant: Participant): string => `${participant.name}（${participant.type}）`;

  function renderOptions(): void {
    const term = assigneeSearch.value.trim().toLowerCase();
    visible = term
      ? participants.filter((participant) =>
          `${participant.name} ${participant.type}`.toLowerCase().includes(term),
        )
      : participants.slice();
    activeOption = Math.max(0, Math.min(activeOption, visible.length - 1));
    assigneeList.textContent = '';
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'assignee-empty';
      empty.textContent = participants.length ? t('card_no_match') : t('card_no_assignees');
      assigneeList.append(empty);
      return;
    }
    visible.forEach((participant, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'assignee-option' + (index === activeOption ? ' active' : '');
      option.dataset.index = String(index);
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(participant === picked));
      const mark = document.createElement('span');
      mark.className = 'assignee-mark';
      mark.textContent = '✓';
      const name = document.createElement('span');
      name.className = 'assignee-name';
      name.textContent = labelOf(participant);
      option.append(mark, name);
      assigneeList.append(option);
    });
  }

  /** The menu floats above the card: the card itself scrolls and would clip it. */
  function positionMenu(): void {
    const rect = assigneeBtn.getBoundingClientRect();
    const width = Math.min(rect.width, window.innerWidth - 16);
    assigneeMenu.style.width = `${width}px`;
    assigneeMenu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const height = Math.max(140, Math.min(252, Math.max(below, above)));
    assigneeMenu.style.maxHeight = `${height}px`;
    if (below >= 150 || below >= above) {
      assigneeMenu.style.top = `${rect.bottom + 6}px`;
      assigneeMenu.style.bottom = '';
    } else {
      assigneeMenu.style.top = '';
      assigneeMenu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
    }
  }

  function openMenu(): void {
    if (!participants.length) return;
    assigneeSearch.value = '';
    activeOption = Math.max(0, participants.indexOf(picked as Participant));
    renderOptions();
    assigneeMenu.hidden = false;
    assigneeBtn.setAttribute('aria-expanded', 'true');
    positionMenu();
    assigneeSearch.focus();
  }

  function closeMenu(): void {
    if (assigneeMenu.hidden) return;
    assigneeMenu.hidden = true;
    assigneeBtn.setAttribute('aria-expanded', 'false');
  }

  function pick(participant: Participant): void {
    picked = participant;
    assigneeValue.textContent = labelOf(participant);
    closeMenu();
    assigneeBtn.focus();
  }

  function selectedAssignee(): Participant | null {
    return picked;
  }

  function close(saveDraft: boolean): void {
    if (saveDraft && (noteEl.value.trim() || acceptanceEl.value.trim())) {
      draft.url = location.href;
      draft.selector = input.anchor.selector;
      draft.note = noteEl.value;
      draft.acceptance = acceptanceEl.value;
    }
    window.removeEventListener('keydown', onCardKey, true);
    window.removeEventListener('resize', closeMenu);
    host.remove();
    if (cardHost === host) cardHost = null;
  }

  function setBusy(next: boolean): void {
    busy = next;
    fileBtn.disabled = next;
    editorBtn.disabled = next;
    againBtn.disabled = next;
  }

  async function fileCard(): Promise<void> {
    if (busy) return;
    const note = noteEl.value.trim();
    if (!note) {
      setCardStatus(statusEl, t('card_pick_first'), 'err');
      noteEl.focus();
      return;
    }
    setBusy(true);
    setCardStatus(statusEl, t('card_filing'));
    try {
      const result = (await chrome.runtime.sendMessage({
        type: 'nudge.file-card',
        payload: { note, acceptance: acceptanceEl.value, assignee: selectedAssignee() },
      })) as { ok?: boolean; id?: string; error?: string; shotPath?: string | null } | undefined;

      if (result?.ok) {
        filed = true;
        draft.url = '';
        draft.selector = '';
        const id = result.id ? ` ${result.id}` : '';
        setCardStatus(
          statusEl,
          result.shotPath ? t('card_created_shot', [id]) : t('card_created', [id]),
          'ok',
        );
        fileBtn.textContent = t('card_file_again');
        setBusy(false);
      } else {
        setCardStatus(statusEl, result?.error ?? t('card_failed'), 'err');
        setBusy(false);
      }
    } catch (error) {
      setCardStatus(statusEl, String(error), 'err');
      setBusy(false);
    }
  }

  /** Keep the editor path lossless: stage the typed text onto the capture. */
  async function stageDraftForEditor(): Promise<void> {
    try {
      const stored = (await chrome.storage.local.get(['nudge.lastCapture'])) as Record<string, unknown>;
      const capture = stored['nudge.lastCapture'] as Record<string, unknown> | undefined;
      if (!capture) return;
      await chrome.storage.local.set({
        'nudge.lastCapture': { ...capture, note: noteEl.value, acceptance: acceptanceEl.value },
      });
    } catch {
      // The editor simply opens with empty fields; never block the jump.
    }
  }

  function onCardKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (!assigneeMenu.hidden) {
        closeMenu();
        assigneeBtn.focus();
        return;
      }
      close(true);
      return;
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (filed) {
        close(false);
        start();
      } else {
        void fileCard();
      }
    }
  }

  fileBtn.addEventListener('click', () => {
    if (filed) {
      close(false);
      start();
      return;
    }
    void fileCard();
  });
  editorBtn.addEventListener('click', () => {
    if (busy) return;
    void (async () => {
      await stageDraftForEditor();
      await chrome.runtime.sendMessage({ type: 'nudge.open-editor' });
      close(false);
    })();
  });
  againBtn.addEventListener('click', () => {
    if (busy) return;
    close(false);
    start();
  });
  closeBtn.addEventListener('click', () => close(true));

  assigneeBtn.addEventListener('click', () => {
    if (assigneeMenu.hidden) openMenu();
    else closeMenu();
  });
  assigneeSearch.addEventListener('input', () => {
    activeOption = 0;
    renderOptions();
  });
  assigneeList.addEventListener('click', (event) => {
    const option = (event.target as Element | null)?.closest('.assignee-option') as HTMLElement | null;
    if (!option) return;
    const participant = visible[Number(option.dataset.index)];
    if (participant) pick(participant);
  });
  assigneeMenu.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!visible.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      activeOption = (activeOption + step + visible.length) % visible.length;
      renderOptions();
      (assigneeList.querySelector('.assignee-option.active') as HTMLElement | null)?.scrollIntoView({
        block: 'nearest',
      });
      return;
    }
    if (event.key === 'Enter') {
      const participant = visible[activeOption];
      if (!participant) return;
      event.preventDefault();
      event.stopPropagation();
      pick(participant);
    }
  });
  // A click anywhere else in the card, a scroll or a resize collapses the menu.
  card.addEventListener(
    'click',
    (event) => {
      if (assigneeMenu.hidden) return;
      if ((event.target as Element | null)?.closest('.assignee')) return;
      closeMenu();
    },
    true,
  );
  card.addEventListener('scroll', closeMenu, { passive: true });
  window.addEventListener('resize', closeMenu);

  window.addEventListener('keydown', onCardKey, true);
  assigneeHint.textContent = t('card_assignee_loading');

  noteEl.focus();

  // Assignees load in the background: a missing roster must never block filing.
  void (async () => {
    try {
      const result = (await chrome.runtime.sendMessage({ type: 'nudge.list-participants' })) as
        | { ok?: boolean; participants?: Participant[]; error?: string }
        | undefined;
      if (result?.ok && Array.isArray(result.participants)) {
        participants = result.participants;
        assigneeHint.textContent = participants.length
          ? t('card_count', [String(participants.length)])
          : t('card_none');
      } else {
        assigneeHint.textContent = result?.error ? t('card_assignee_error') : '';
      }
    } catch {
      assigneeHint.textContent = t('card_assignee_error');
    }
  })();
}
