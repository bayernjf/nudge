/**
 * nudge content script.
 *
 * Self-contained on purpose: MV3 injected scripts are classic scripts, so an
 * `import` at the top of this file would fail at injection time. Everything the
 * picker needs lives here; the exported pure helpers are re-imported by the
 * test suite from `dist/content.js` (ESM) and never touch `document` at module
 * scope, so importing them in Node is safe.
 */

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
  box: HTMLDivElement;
  hint: HTMLDivElement;
  root: HTMLDivElement;
}

function mountOverlay(): OverlayNodes {
  const root = document.createElement('div');
  root.id = '__nudge_root';
  root.setAttribute('style', 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;');

  const box = document.createElement('div');
  box.setAttribute(
    'style',
    'all:initial;position:fixed;border:2px solid #2f6feb;background:rgba(47,111,235,0.12);' +
      'border-radius:3px;pointer-events:none;transition:all 60ms linear;',
  );

  const hint = document.createElement('div');
  hint.setAttribute(
    'style',
    'all:initial;position:fixed;left:50%;top:12px;transform:translateX(-50%);' +
      'background:#111;color:#fff;font:12px/1.6 -apple-system,system-ui,sans-serif;' +
      'padding:6px 12px;border-radius:999px;opacity:0.92;pointer-events:none;',
  );
  hint.textContent = 'nudge · 点击元素选中，Esc 退出';

  root.append(box, hint);
  document.documentElement.append(root);
  return { box, hint, root };
}

function unhover(nodes: OverlayNodes): void {
  nodes.box.style.width = '0px';
  nodes.box.style.height = '0px';
}

function highlight(nodes: OverlayNodes, el: Element): void {
  const rect = el.getBoundingClientRect();
  nodes.box.style.left = `${rect.left}px`;
  nodes.box.style.top = `${rect.top}px`;
  nodes.box.style.width = `${rect.width}px`;
  nodes.box.style.height = `${rect.height}px`;
}

/** Entry point, called by the classic-script boot shim. */
export function start(): void {
  if (document.getElementById('__nudge_root')) return;

  const nodes = mountOverlay();
  let current: Element | null = null;
  let done = false;

  function cleanup(): void {
    if (done) return;
    done = true;
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    nodes.root.remove();
  }

  function onMove(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (!target || target.closest('#__nudge_root')) return;
    if (target === current) return;
    current = target;
    highlight(nodes, target);
  }

  async function onClick(event: MouseEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const target = event.target as Element | null;
    if (!target) return;
    cleanup();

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

    const capture = {
      anchor,
      page: pageContext(),
      note: '',
      screenshot: null,
      capturedAt: new Date().toISOString(),
    };
    try {
      await chrome.storage.local.set({ 'nudge.lastCapture': capture });
    } catch {
      // Storage failure must not lose the capture silently in the UI thread;
      // the popup re-reads storage, so a failure here just means "nothing saved".
    }
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup();
    }
  }

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', () => unhover(nodes), { once: true });
}
