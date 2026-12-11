/** Popup: show the last capture, annotate the screenshot, collect the note, file the card. */

type Tool = 'rect' | 'arrow' | 'text';

type Annotation =
  | { type: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { type: 'arrow'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { type: 'text'; x: number; y: number; text: string; color: string };

function normalizeRect(x1: number, y1: number, x2: number, y2: number) {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

function arrowWings(x1: number, y1: number, x2: number, y2: number, size: number) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const wing = Math.PI / 7;
  return {
    hx1: x2 - size * Math.cos(angle - wing),
    hy1: y2 - size * Math.sin(angle - wing),
    hx2: x2 - size * Math.cos(angle + wing),
    hy2: y2 - size * Math.sin(angle + wing),
  };
}

function toNatural(
  clientX: number,
  clientY: number,
  clientW: number,
  clientH: number,
  naturalW: number,
  naturalH: number,
) {
  return {
    x: clientW > 0 ? (clientX / clientW) * naturalW : 0,
    y: clientH > 0 ? (clientY / clientH) * naturalH : 0,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

interface ParticipantRef {
  type: 'human' | 'agent' | 'role' | 'team';
  id: string;
  name: string;
}

interface Anchor {
  selector: string;
  tag: string;
  text: string;
  attrs: Record<string, string>;
  rect: { x: number; y: number; width: number; height: number };
  styles: Record<string, string>;
  component: { stack: string[]; source: { fileName: string; lineNumber: number } | null } | null;
}

interface Capture {
  anchor: Anchor;
  page: {
    url: string;
    title: string;
    viewport: { width: number; height: number };
    dpr: number;
    theme: 'light' | 'dark' | 'unknown';
  };
  note: string;
  acceptance: string;
  screenshot: string | null;
  annotations: Annotation[];
  capturedAt: string;
}

interface Settings {
  zeusBaseUrl: string;
  zeusToken: string;
  defaultRepo: string;
}

const SETTINGS_KEY = 'nudge.settings';
const CAPTURE_KEY = 'nudge.lastCapture';
const ANNOTATE_COLOR = '#e5484d';
const DEFAULTS: Settings = { zeusBaseUrl: 'http://127.0.0.1:8787', zeusToken: '', defaultRepo: '' };

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const nodes = {
  capture: el<HTMLElement>('capture'),
  shotRow: el<HTMLElement>('shotRow'),
  board: el<HTMLCanvasElement>('board'),
  textInput: el<HTMLInputElement>('textInput'),
  empty: el<HTMLElement>('empty'),
  selector: el<HTMLElement>('selector'),
  componentRow: el<HTMLElement>('componentRow'),
  component: el<HTMLElement>('component'),
  sourceRow: el<HTMLElement>('sourceRow'),
  source: el<HTMLElement>('source'),
  page: el<HTMLElement>('page'),
  note: el<HTMLTextAreaElement>('note'),
  acceptance: el<HTMLTextAreaElement>('acceptance'),
  pick: el<HTMLButtonElement>('pick'),
  file: el<HTMLButtonElement>('file'),
  status: el<HTMLElement>('status'),
  undo: el<HTMLButtonElement>('undo'),
  clear: el<HTMLButtonElement>('clear'),
  zeusBaseUrl: el<HTMLInputElement>('zeusBaseUrl'),
  zeusToken: el<HTMLInputElement>('zeusToken'),
  defaultRepo: el<HTMLInputElement>('defaultRepo'),
  saveSettings: el<HTMLButtonElement>('saveSettings'),
};

const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool-btn'));

let current: Capture | null = null;
let settings: Settings = { ...DEFAULTS };

let baseImage: HTMLImageElement | null = null;
let tool: Tool = 'rect';
let draft: Annotation | null = null;
let drawing = false;
let draftStart = { x: 0, y: 0 };
let textPos: { x: number; y: number } | null = null;

function setStatus(text: string, kind: 'ok' | 'err' | '' = ''): void {
  nodes.status.textContent = text;
  nodes.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function lineWidth(canvas: HTMLCanvasElement): number {
  return Math.max(2, canvas.width * 0.004);
}

function fontSize(canvas: HTMLCanvasElement): number {
  return Math.max(14, canvas.height * 0.022);
}

function drawAnnotation(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, a: Annotation): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (a.type === 'rect') {
    ctx.lineWidth = lineWidth(canvas);
    ctx.strokeStyle = a.color;
    ctx.fillStyle = 'rgba(229, 72, 77, 0.12)';
    ctx.fillRect(a.x, a.y, a.w, a.h);
    ctx.strokeRect(a.x, a.y, a.w, a.h);
    return;
  }

  if (a.type === 'arrow') {
    const width = lineWidth(canvas);
    ctx.lineWidth = width;
    ctx.strokeStyle = a.color;
    ctx.beginPath();
    ctx.moveTo(a.x1, a.y1);
    ctx.lineTo(a.x2, a.y2);
    ctx.stroke();

    const head = arrowWings(a.x1, a.y1, a.x2, a.y2, width * 4);
    ctx.beginPath();
    ctx.moveTo(a.x2, a.y2);
    ctx.lineTo(head.hx1, head.hy1);
    ctx.moveTo(a.x2, a.y2);
    ctx.lineTo(head.hx2, head.hy2);
    ctx.stroke();
    return;
  }

  const size = fontSize(canvas);
  ctx.font = `${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.lineWidth = Math.max(3, size * 0.25);
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(a.text, a.x, a.y);
  ctx.fillStyle = a.color;
  ctx.fillText(a.text, a.x, a.y);
}

function renderBoard(): void {
  const ctx = nodes.board.getContext('2d');
  if (!ctx || !baseImage) return;
  ctx.clearRect(0, 0, nodes.board.width, nodes.board.height);
  ctx.drawImage(baseImage, 0, 0);
  const annotations = current?.annotations ?? [];
  for (const a of annotations) drawAnnotation(ctx, nodes.board, a);
  if (draft) drawAnnotation(ctx, nodes.board, draft);
}

function loadBaseImage(src: string): void {
  const img = new Image();
  img.onload = () => {
    baseImage = img;
    nodes.board.width = img.naturalWidth;
    nodes.board.height = img.naturalHeight;
    renderBoard();
  };
  img.src = src;
}

function pointerNatural(event: MouseEvent): { x: number; y: number } {
  const rect = nodes.board.getBoundingClientRect();
  return toNatural(
    event.clientX - rect.left,
    event.clientY - rect.top,
    rect.width,
    rect.height,
    nodes.board.width,
    nodes.board.height,
  );
}

function syncToolActive(): void {
  for (const btn of toolButtons) {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  }
}

function cancelText(): void {
  textPos = null;
  nodes.textInput.hidden = true;
}

async function persist(): Promise<void> {
  if (!current) return;
  // Sync the two free-text fields before writing: `current` is what gets read
  // back by render(), so anything not copied here is lost on the next round-trip.
  current.note = nodes.note.value;
  current.acceptance = nodes.acceptance.value;
  await chrome.storage.local.set({ [CAPTURE_KEY]: current });
}

function render(capture: Capture | null): void {
  current = capture;
  cancelText();
  draft = null;
  drawing = false;

  if (!capture) {
    nodes.capture.hidden = true;
    nodes.shotRow.hidden = true;
    nodes.empty.hidden = false;
    nodes.file.disabled = true;
    return;
  }

  nodes.capture.hidden = false;
  nodes.empty.hidden = true;

  if (capture.screenshot) {
    nodes.shotRow.hidden = false;
    loadBaseImage(capture.screenshot);
  } else {
    nodes.shotRow.hidden = true;
  }

  nodes.selector.textContent = capture.anchor.selector;
  nodes.page.textContent = `${capture.page.url} · ${capture.page.viewport.width}×${capture.page.viewport.height} @${capture.page.dpr}x`;

  const component = capture.anchor.component;
  const stack = component?.stack ?? [];
  nodes.componentRow.hidden = stack.length === 0;
  nodes.component.textContent = stack.slice(0, 4).join(' ← ');

  const source = component?.source;
  nodes.sourceRow.hidden = !source;
  nodes.source.textContent = source ? `${source.fileName}:${source.lineNumber}` : '';

  nodes.note.value = capture.note ?? '';
  nodes.acceptance.value = capture.acceptance ?? '';
  nodes.file.disabled = false;
}

async function load(): Promise<void> {
  const stored = (await chrome.storage.local.get([SETTINGS_KEY, CAPTURE_KEY])) as Record<string, unknown>;
  settings = { ...DEFAULTS, ...((stored[SETTINGS_KEY] as Partial<Settings> | undefined) ?? {}) };
  nodes.zeusBaseUrl.value = settings.zeusBaseUrl;
  nodes.zeusToken.value = settings.zeusToken;
  nodes.defaultRepo.value = settings.defaultRepo;
  const storedCapture = (stored[CAPTURE_KEY] as Partial<Capture> | undefined) ?? null;
  render(storedCapture ? ({ ...storedCapture, annotations: storedCapture.annotations ?? [] } as Capture) : null);
}

/** Compose base image + annotations into a single PNG data URL (for filing later). */
function composeAnnotated(): string | null {
  if (!baseImage) return current?.screenshot ?? null;
  const c = document.createElement('canvas');
  c.width = baseImage.naturalWidth;
  c.height = baseImage.naturalHeight;
  const ctx = c.getContext('2d');
  if (!ctx) return current?.screenshot ?? null;
  ctx.drawImage(baseImage, 0, 0);
  for (const a of current?.annotations ?? []) drawAnnotation(ctx, c, a);
  return c.toDataURL('png');
}

/** Human-readable body: what a reader needs to get to the same element. */
function buildDescription(capture: Capture, repo: string): string {
  const lines: string[] = [];
  const note = nodes.note.value.trim();
  if (note) lines.push(note, '');

  lines.push('### 锚点');
  lines.push(`- 页面：${capture.page.url}`);
  lines.push(`- 元素：\`${capture.anchor.selector}\`（${capture.anchor.tag}）`);
  if (capture.anchor.text) lines.push(`- 文本：${capture.anchor.text}`);
  lines.push(
    `- 视口：${capture.page.viewport.width}×${capture.page.viewport.height} @${capture.page.dpr}x · ${capture.page.theme}`,
  );
  if (repo) lines.push(`- repo：${repo}`);

  const component = capture.anchor.component;
  if (component && component.stack.length > 0) {
    lines.push('', '### 组件');
    lines.push(component.stack.slice(0, 6).join(' ← '));
  }
  if (component?.source) {
    lines.push('', `### 源码\n${component.source.fileName}:${component.source.lineNumber}`);
  }

  const styles = Object.entries(capture.anchor.styles);
  if (styles.length > 0) {
    lines.push('', '### 计算样式');
    for (const [key, value] of styles) lines.push(`- ${key}: ${value}`);
  }

  return lines.join('\n');
}

function titleFor(capture: Capture): string {
  const note = nodes.note.value.trim().split('\n')[0] ?? '';
  const text = capture.anchor.text.slice(0, 40);
  const base = note || text || capture.anchor.selector;
  return base.length > 72 ? base.slice(0, 72) : base;
}

// --- Board interaction -------------------------------------------------------

nodes.board.addEventListener('mousedown', (event) => {
  if (!current) return;
  event.preventDefault();
  const point = pointerNatural(event);

  if (tool === 'text') {
    textPos = point;
    const rect = nodes.board.getBoundingClientRect();
    nodes.textInput.hidden = false;
    nodes.textInput.style.left = `${(point.x / nodes.board.width) * rect.width}px`;
    nodes.textInput.style.top = `${(point.y / nodes.board.height) * rect.height}px`;
    nodes.textInput.value = '';
    nodes.textInput.focus();
    return;
  }

  drawing = true;
  draftStart = point;
  draft =
    tool === 'rect'
      ? { type: 'rect', x: point.x, y: point.y, w: 0, h: 0, color: ANNOTATE_COLOR }
      : { type: 'arrow', x1: point.x, y1: point.y, x2: point.x, y2: point.y, color: ANNOTATE_COLOR };
});

nodes.board.addEventListener('mousemove', (event) => {
  if (!drawing || !draft) return;
  const point = pointerNatural(event);
  if (draft.type === 'rect') {
    const rect = normalizeRect(draftStart.x, draftStart.y, point.x, point.y);
    draft = { type: 'rect', ...rect, color: ANNOTATE_COLOR };
  } else if (draft.type === 'arrow') {
    draft = { type: 'arrow', x1: draftStart.x, y1: draftStart.y, x2: point.x, y2: point.y, color: ANNOTATE_COLOR };
  }
  renderBoard();
});

window.addEventListener('mouseup', () => {
  if (!drawing || !current) return;
  drawing = false;
  if (draft) {
    let valid = false;
    if (draft.type === 'rect') valid = draft.w > 2 && draft.h > 2;
    else if (draft.type === 'arrow') valid = Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 2;
    if (valid) {
      current.annotations.push(roundAnnotation(draft));
      void persist();
    }
  }
  draft = null;
  renderBoard();
});

function roundAnnotation(a: Annotation): Annotation {
  if (a.type === 'rect') return { ...a, x: round1(a.x), y: round1(a.y), w: round1(a.w), h: round1(a.h) };
  if (a.type === 'arrow') {
    return { ...a, x1: round1(a.x1), y1: round1(a.y1), x2: round1(a.x2), y2: round1(a.y2) };
  }
  return { ...a, x: round1(a.x), y: round1(a.y) };
}

function commitText(): void {
  if (!current || !textPos) return;
  const text = nodes.textInput.value.trim();
  if (text) {
    current.annotations.push({ type: 'text', x: round1(textPos.x), y: round1(textPos.y), text, color: ANNOTATE_COLOR });
    void persist();
  }
  cancelText();
  renderBoard();
}

nodes.textInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitText();
  } else if (event.key === 'Escape') {
    cancelText();
  }
});

nodes.textInput.addEventListener('blur', commitText);

// Typing alone must survive closing the popup, not only drawing does.
let noteTimer = 0;
function scheduleNoteSave(): void {
  window.clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => void persist(), 400);
}
nodes.note.addEventListener('input', scheduleNoteSave);
nodes.acceptance.addEventListener('input', scheduleNoteSave);

for (const btn of toolButtons) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.tool;
    if (next === 'rect' || next === 'arrow' || next === 'text') {
      tool = next;
      cancelText();
      syncToolActive();
    }
  });
}

nodes.undo.addEventListener('click', () => {
  if (!current || current.annotations.length === 0) return;
  current.annotations.pop();
  void persist();
  renderBoard();
});

nodes.clear.addEventListener('click', () => {
  if (!current || current.annotations.length === 0) return;
  current.annotations = [];
  void persist();
  renderBoard();
});

// --- Wiring ------------------------------------------------------------------

nodes.pick.addEventListener('click', () => {
  setStatus('已进入选取模式，去页面上点一个元素');
  void chrome.runtime.sendMessage({ type: 'nudge.start-picker' });
});

nodes.file.addEventListener('click', () => {
  if (!current) return;
  const repo = settings.defaultRepo.trim();
  const annotated = composeAnnotated();
  const payload = {
    title: titleFor(current),
    description: buildDescription(current, repo),
    acceptance: nodes.acceptance.value.trim(),
    assignee: null as ParticipantRef | null,
    repo,
    screenshot: annotated,
  };

  nodes.file.disabled = true;
  setStatus('提交中…');
  void chrome.runtime
    .sendMessage({ type: 'nudge.create-card', payload })
    .then((result: { ok: boolean; id?: string; error?: string }) => {
      if (result?.ok) {
        setStatus(`已创建 ${result.id ?? ''}`.trim(), 'ok');
      } else {
        setStatus(result?.error ?? '创建失败', 'err');
        nodes.file.disabled = false;
      }
    })
    .catch((error: unknown) => {
      setStatus(String(error), 'err');
      nodes.file.disabled = false;
    });
});

nodes.saveSettings.addEventListener('click', () => {
  const next: Settings = {
    zeusBaseUrl: nodes.zeusBaseUrl.value.trim() || DEFAULTS.zeusBaseUrl,
    zeusToken: nodes.zeusToken.value.trim(),
    defaultRepo: nodes.defaultRepo.value.trim(),
  };
  settings = next;
  void chrome.storage.local.set({ [SETTINGS_KEY]: next }).then(() => setStatus('设置已保存', 'ok'));
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(CAPTURE_KEY in changes)) return;
  const next = (changes[CAPTURE_KEY]?.newValue as Partial<Capture> | undefined) ?? null;
  // Round-trip of our own persist(): the form already shows the truth, and a
  // full render() here would wipe whatever the user is typing.
  if (current && next && next.capturedAt === current.capturedAt) return;
  render(next ? ({ ...next, annotations: next.annotations ?? [] } as Capture) : null);
});

syncToolActive();
void load();

export {};
