/**
 * Full-page annotation editor. The popup only captures; this page is where the
 * screenshot is big enough to actually aim at a 40px button.
 */

import {
  arrowWings,
  normalizeRect,
  round1,
  toNatural,
  type Annotation,
} from './annotate.js';
import {
  CAPTURE_KEY,
  boardUrl,
  buildDescription,
  loadCapture,
  loadSettings,
  saveCapture,
  shotFileName,
  titleFor,
  type Capture,
  type ParticipantRef,
  type Settings,
} from './capture.js';
import { applyI18n, pickerShortcut, t } from './i18n.js';
import { renderShortcutSheet } from './shortcuts.js';

type Tool = 'select' | 'rect' | 'arrow' | 'text';

const ANNOTATE_COLOR = '#e5484d';

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const nodes = {
  board: el<HTMLCanvasElement>('board'),
  wrap: document.querySelector<HTMLElement>('.board-wrap') as HTMLElement,
  zoom: el<HTMLButtonElement>('zoom'),
  focus: el<HTMLButtonElement>('focus'),
  hint: el<HTMLElement>('hint'),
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
  assigneeBtn: el<HTMLButtonElement>('assigneeBtn'),
  assigneeValue: el<HTMLElement>('assigneeValue'),
  assigneeHint: el<HTMLElement>('assigneeHint'),
  assigneeMenu: el<HTMLElement>('assigneeMenu'),
  assigneeSearch: el<HTMLInputElement>('assigneeSearch'),
  assigneeList: el<HTMLElement>('assigneeList'),
  file: el<HTMLButtonElement>('file'),
  status: el<HTMLElement>('status'),
  undo: el<HTMLButtonElement>('undo'),
  clear: el<HTMLButtonElement>('clear'),
  close: el<HTMLButtonElement>('close'),
  help: el<HTMLElement>('help'),
  helpBody: el<HTMLElement>('helpBody'),
  helpClose: el<HTMLButtonElement>('helpClose'),
  helpBtn: el<HTMLButtonElement>('helpBtn'),
};

const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool-btn'));

let current: Capture | null = null;
let settings: Settings | null = null;
let baseImage: HTMLImageElement | null = null;
let tool: Tool = 'select';
let draft: Annotation | null = null;
let drawing = false;
let draftStart = { x: 0, y: 0 };
let textPos: { x: number; y: number } | null = null;
let selected = -1;
let helpOpen = false;
let moving: { index: number; start: { x: number; y: number }; orig: Annotation } | null = null;
let resizing:
  | {
      index: number;
      corner: 'nw' | 'ne' | 'sw' | 'se';
      start: { x: number; y: number };
      orig: { x: number; y: number; w: number; h: number };
    }
  | null = null;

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

function textFont(canvas: HTMLCanvasElement): string {
  return `600 ${fontSize(canvas)}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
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
  ctx.font = textFont(canvas);
  ctx.textBaseline = 'top';
  ctx.lineWidth = Math.max(3, size * 0.25);
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(a.text, a.x, a.y);
  ctx.fillStyle = a.color;
  ctx.fillText(a.text, a.x, a.y);
}

/** Distance from a point to a segment, in natural pixels. */
function segmentDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  if (len === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Box an annotation occupies, in natural pixels; used for selection and drag. */
function annotationBounds(a: Annotation): { x: number; y: number; w: number; h: number } {
  if (a.type === 'rect') return { x: a.x, y: a.y, w: a.w, h: a.h };
  if (a.type === 'arrow') {
    return {
      x: Math.min(a.x1, a.x2),
      y: Math.min(a.y1, a.y2),
      w: Math.abs(a.x2 - a.x1),
      h: Math.abs(a.y2 - a.y1),
    };
  }
  const ctx = nodes.board.getContext('2d');
  const size = fontSize(nodes.board);
  let width = a.text.length * size * 0.6;
  if (ctx) {
    ctx.font = textFont(nodes.board);
    width = ctx.measureText(a.text).width;
  }
  return { x: a.x, y: a.y, w: width, h: size * 1.25 };
}

/** Topmost annotation under the pointer. Rectangles accept their interior. */
function hitAnnotation(point: { x: number; y: number }): number {
  if (!current) return -1;
  const tol = Math.max(6, lineWidth(nodes.board) * 1.5);
  for (let i = current.annotations.length - 1; i >= 0; i -= 1) {
    const a = current.annotations[i];
    if (!a) continue;
    if (a.type === 'arrow') {
      if (segmentDistance(point.x, point.y, a.x1, a.y1, a.x2, a.y2) <= tol) return i;
      continue;
    }
    const b = annotationBounds(a);
    if (
      point.x >= b.x - tol &&
      point.x <= b.x + b.w + tol &&
      point.y >= b.y - tol &&
      point.y <= b.y + b.h + tol
    ) {
      return i;
    }
  }
  return -1;
}

/** Which corner handle of the selected rectangle, if any, is under the pointer. */
function hitHandle(point: { x: number; y: number }): 'nw' | 'ne' | 'sw' | 'se' | null {
  const a = selected >= 0 ? current?.annotations[selected] : undefined;
  if (!a || a.type !== 'rect') return null;
  const tol = Math.max(9, lineWidth(nodes.board) * 1.6);
  const corners: Array<['nw' | 'ne' | 'sw' | 'se', number, number]> = [
    ['nw', a.x, a.y],
    ['ne', a.x + a.w, a.y],
    ['sw', a.x, a.y + a.h],
    ['se', a.x + a.w, a.y + a.h],
  ];
  for (const [corner, cx, cy] of corners) {
    if (Math.abs(point.x - cx) <= tol && Math.abs(point.y - cy) <= tol) return corner;
  }
  return null;
}

function translateAnnotation(a: Annotation, dx: number, dy: number): Annotation {  if (a.type === 'rect') return { ...a, x: a.x + dx, y: a.y + dy };
  if (a.type === 'arrow') {
    return { ...a, x1: a.x1 + dx, y1: a.y1 + dy, x2: a.x2 + dx, y2: a.y2 + dy };
  }
  return { ...a, x: a.x + dx, y: a.y + dy };
}

/** Dashed box + corner handles so the dragged annotation reads as selected. */
function drawSelection(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, a: Annotation): void {
  const b = annotationBounds(a);
  const pad = Math.max(5, lineWidth(canvas));
  const x = b.x - pad;
  const y = b.y - pad;
  const w = b.w + pad * 2;
  const h = b.h + pad * 2;
  ctx.save();
  ctx.lineWidth = Math.max(1.5, lineWidth(canvas) * 0.5);
  ctx.strokeStyle = '#60a5fa';
  ctx.setLineDash([8, 5]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  const s = Math.max(5, lineWidth(canvas));
  ctx.fillStyle = '#60a5fa';
  const corners: Array<[number, number]> = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
  }
  ctx.restore();
}

function renderBoard(): void {
  const ctx = nodes.board.getContext('2d');
  if (!ctx || !baseImage) return;
  ctx.clearRect(0, 0, nodes.board.width, nodes.board.height);
  ctx.drawImage(baseImage, 0, 0);
  for (const a of current?.annotations ?? []) drawAnnotation(ctx, nodes.board, a);
  const picked = selected >= 0 ? current?.annotations[selected] : undefined;
  if (picked) drawSelection(ctx, nodes.board, picked);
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
  for (const btn of toolButtons) btn.classList.toggle('active', btn.dataset.tool === tool);
  nodes.board.style.cursor = tool === 'select' ? 'default' : 'crosshair';
}

function cancelText(): void {
  textPos = null;
  nodes.textInput.hidden = true;
}

async function persist(): Promise<void> {
  if (!current) return;
  current.note = nodes.note.value;
  current.acceptance = nodes.acceptance.value;
  await saveCapture(current);
}

function render(capture: Capture | null): void {
  current = capture;
  cancelText();
  draft = null;
  drawing = false;

  if (!capture) {
    nodes.empty.hidden = false;
    nodes.file.disabled = true;
    nodes.note.value = '';
    nodes.acceptance.value = '';
    return;
  }

  nodes.empty.hidden = true;
  nodes.selector.textContent = capture.anchor.selector;
  nodes.page.textContent = `${capture.page.url} · ${capture.page.viewport.width}×${capture.page.viewport.height} @${capture.page.dpr}x`;

  const component = capture.anchor.component;
  const stack = component?.stack ?? [];
  nodes.componentRow.hidden = stack.length === 0;
  nodes.component.textContent = stack.slice(0, 6).join(' ← ');

  const source = component?.source;
  nodes.sourceRow.hidden = !source;
  nodes.source.textContent = source ? `${source.fileName}:${source.lineNumber}` : '';

  nodes.note.value = capture.note ?? '';
  nodes.acceptance.value = capture.acceptance ?? '';
  nodes.file.disabled = false;

  if (capture.screenshot) loadBaseImage(capture.screenshot);
}

/** Compose base image + annotations into one PNG data URL. */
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

// --- Board interaction -------------------------------------------------------

/**
 * Open the inline field so its text sits exactly on the picked point: subtract
 * padding/border from the box offset and match the size the annotation will be
 * drawn at, otherwise the text jumps when Enter commits it.
 */
function openTextField(point: { x: number; y: number }): void {
  const rect = nodes.board.getBoundingClientRect();
  const wrap = (nodes.board.parentElement ?? nodes.board).getBoundingClientRect();
  const scale = nodes.board.width > 0 ? rect.width / nodes.board.width : 1;
  const left = rect.left - wrap.left + point.x * scale;
  const top = rect.top - wrap.top + point.y * scale;

  nodes.textInput.hidden = false;
  const cs = getComputedStyle(nodes.textInput);
  const padX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0);
  const padY = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
  nodes.textInput.style.left = `${left - padX}px`;
  nodes.textInput.style.top = `${top - padY}px`;
  nodes.textInput.style.fontSize = `${fontSize(nodes.board) * scale}px`;
  nodes.textInput.style.lineHeight = '1.2';
  nodes.textInput.value = '';
  nodes.textInput.focus();
}

nodes.board.addEventListener('mousedown', (event) => {
  if (!current) return;
  event.preventDefault();
  // The canvas swallows focus, so an open field would never blur: commit first.
  if (!nodes.textInput.hidden) commitText();
  const point = pointerNatural(event);

  // The corner handle of the selected rectangle wins over every other target.
  const handle = hitHandle(point);
  if (handle && selected >= 0) {
    const a = current.annotations[selected];
    if (a && a.type === 'rect') {
      resizing = { index: selected, corner: handle, start: point, orig: { x: a.x, y: a.y, w: a.w, h: a.h } };
      return;
    }
  }

  // A press on an existing annotation drags it, no matter which tool is active.
  const index = hitAnnotation(point);
  if (index >= 0) {
    const picked = current.annotations[index];
    if (picked) {
      selected = index;
      moving = { index, start: point, orig: { ...picked } };
      renderBoard();
      return;
    }
  }

  selected = -1;

  if (tool === 'select') {
    renderBoard();
    return;
  }

  if (tool === 'text') {
    textPos = point;
    openTextField(point);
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
  const point = pointerNatural(event);

  if (resizing) {
    if (!current) return;
    const dx = point.x - resizing.start.x;
    const dy = point.y - resizing.start.y;
    const o = resizing.orig;
    let x1 = o.x;
    let y1 = o.y;
    let x2 = o.x + o.w;
    let y2 = o.y + o.h;
    if (resizing.corner === 'nw') {
      x1 = o.x + dx;
      y1 = o.y + dy;
    } else if (resizing.corner === 'ne') {
      x2 = o.x + o.w + dx;
      y1 = o.y + dy;
    } else if (resizing.corner === 'sw') {
      x1 = o.x + dx;
      y2 = o.y + o.h + dy;
    } else {
      x2 = o.x + o.w + dx;
      y2 = o.y + o.h + dy;
    }
    current.annotations[resizing.index] = {
      type: 'rect',
      ...normalizeRect(x1, y1, x2, y2),
      color: ANNOTATE_COLOR,
    };
    renderBoard();
    return;
  }

  if (moving) {
    if (!current) return;
    const dx = point.x - moving.start.x;
    const dy = point.y - moving.start.y;
    current.annotations[moving.index] = translateAnnotation(moving.orig, dx, dy);
    renderBoard();
    return;
  }

  if (drawing && draft) {
    if (draft.type === 'rect') {
      draft = { type: 'rect', ...normalizeRect(draftStart.x, draftStart.y, point.x, point.y), color: ANNOTATE_COLOR };
    } else if (draft.type === 'arrow') {
      draft = { type: 'arrow', x1: draftStart.x, y1: draftStart.y, x2: point.x, y2: point.y, color: ANNOTATE_COLOR };
    }
    renderBoard();
    return;
  }

  // Idle: advertise what a press would do. Any picked annotation is draggable.
  const handle = hitHandle(point);
  if (handle) {
    nodes.board.style.cursor = handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize';
  } else if (hitAnnotation(point) >= 0) {
    nodes.board.style.cursor = 'move';
  } else {
    nodes.board.style.cursor = tool === 'select' ? 'default' : 'crosshair';
  }
});

window.addEventListener('mouseup', () => {
  if (resizing) {
    const index = resizing.index;
    resizing = null;
    if (current?.annotations[index]) {
      current.annotations[index] = roundAnnotation(current.annotations[index]);
      void persist();
    }
    renderBoard();
    return;
  }
  if (moving) {
    const index = moving.index;
    moving = null;
    if (current?.annotations[index]) {
      current.annotations[index] = roundAnnotation(current.annotations[index]);
      void persist();
    }
    renderBoard();
    return;
  }
  if (!drawing || !current) return;
  drawing = false;
  if (draft) {
    const valid =
      draft.type === 'rect'
        ? draft.w > 2 && draft.h > 2
        : draft.type === 'arrow'
          ? Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 2
          : true;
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
    renderBoard();
  }
});

nodes.textInput.addEventListener('blur', commitText);

// --- Wiring ------------------------------------------------------------------

let noteTimer = 0;
function scheduleNoteSave(): void {
  window.clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => void persist(), 400);
}
nodes.note.addEventListener('input', scheduleNoteSave);
nodes.acceptance.addEventListener('input', scheduleNoteSave);

// --- Zoom & focus ------------------------------------------------------------

let zoom: 'fit' | '100' = 'fit';
let focused = false;

function syncZoom(): void {
  const oneToOne = zoom === '100';
  nodes.wrap.classList.toggle('zoom-100', oneToOne);
  nodes.zoom.textContent = oneToOne ? t('editor_zoom_real') : t('editor_zoom_fit');
  nodes.zoom.classList.toggle('active', oneToOne);
}

function syncFocus(): void {
  document.querySelector('main')?.classList.toggle('focus', focused);
  nodes.focus.textContent = focused ? t('editor_focus_exit') : t('editor_focus');
  nodes.focus.classList.toggle('active', focused);
  nodes.hint.textContent = focused ? t('editor_hint_focus') : t('editor_hint');
}

nodes.zoom.addEventListener('click', () => {
  zoom = zoom === 'fit' ? '100' : 'fit';
  syncZoom();
});

nodes.focus.addEventListener('click', () => {
  focused = !focused;
  syncFocus();
});

for (const btn of toolButtons) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.tool;
    if (next === 'select' || next === 'rect' || next === 'arrow' || next === 'text') {
      tool = next;
      selected = -1;
      moving = null;
      resizing = null;
      cancelText();
      syncToolActive();
      renderBoard();
    }
  });
}

nodes.undo.addEventListener('click', () => {
  if (!current || current.annotations.length === 0) return;
  current.annotations.pop();
  selected = -1;
  moving = null;
  resizing = null;
  void persist();
  renderBoard();
});

nodes.clear.addEventListener('click', () => {
  if (!current || current.annotations.length === 0) return;
  current.annotations = [];
  selected = -1;
  moving = null;
  resizing = null;
  void persist();
  renderBoard();
});

nodes.close.addEventListener('click', () => window.close());

document.addEventListener('keydown', (event) => {
  if (
    event.target instanceof HTMLTextAreaElement ||
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLSelectElement
  ) {
    return;
  }
  // The sheet owns the keyboard while it is up: Esc closes it first (it must
  // not fall through to "cancel selection"), and a stray tool key must not
  // switch the tool behind the overlay.
  if (helpOpen) {
    if (event.key === 'Escape' || isHelpKey(event)) {
      event.preventDefault();
      setHelp(false);
    }
    return;
  }
  if (isHelpKey(event)) {
    event.preventDefault();
    setHelp(true);
    return;
  }
  if (event.key === 'Escape' && selected >= 0) {
    selected = -1;
    renderBoard();
    return;
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && selected >= 0) {
    event.preventDefault();
    if (current?.annotations[selected]) {
      current.annotations.splice(selected, 1);
      void persist();
    }
    selected = -1;
    renderBoard();
    return;
  }
  const key = event.key.toLowerCase();
  if (key === 'v' || key === 'r' || key === 'a' || key === 't') {
    tool = key === 'v' ? 'select' : key === 'r' ? 'rect' : key === 'a' ? 'arrow' : 'text';
    selected = -1;
    moving = null;
    resizing = null;
    cancelText();
    syncToolActive();
    renderBoard();
    return;
  }
  if (key === 'f') {
    focused = !focused;
    syncFocus();
    return;
  }
  if (key === '0') {
    zoom = zoom === 'fit' ? '100' : 'fit';
    syncZoom();
  }
});

// --- Assignee ----------------------------------------------------------------

let participants: ParticipantRef[] = [];
let pickedAssignee: ParticipantRef | null = null;
let visibleParticipants: ParticipantRef[] = [];
/** Row index inside the rendered list, counting the "Unassigned" row when present. */
let activeRow = 0;

function assigneeLabel(participant: ParticipantRef): string {
  return `${participant.name}（${participant.type}）`;
}

/**
 * The list opens with an "Unassigned" row so the choice can be undone, then one
 * row per participant. The search term hides that row, so every index below is
 * expressed as a row offset rather than a participant index.
 */
function renderOptions(): void {
  const term = nodes.assigneeSearch.value.trim().toLowerCase();
  visibleParticipants = term
    ? participants.filter((participant) =>
        `${participant.name} ${participant.type}`.toLowerCase().includes(term),
      )
    : participants.slice();
  const offset = term ? 0 : 1;
  activeRow = Math.max(0, Math.min(activeRow, visibleParticipants.length + offset - 1));
  nodes.assigneeList.textContent = '';

  if (!term) {
    const none = document.createElement('button');
    none.type = 'button';
    none.className = 'assignee-option' + (activeRow === 0 ? ' active' : '');
    none.dataset.none = '1';
    none.setAttribute('role', 'option');
    none.setAttribute('aria-selected', String(pickedAssignee === null));
    const noneMark = document.createElement('span');
    noneMark.className = 'assignee-mark';
    noneMark.textContent = '✓';
    const noneName = document.createElement('span');
    noneName.className = 'assignee-name';
    noneName.textContent = t('editor_unassigned');
    none.append(noneMark, noneName);
    nodes.assigneeList.append(none);
  }

  if (!visibleParticipants.length) {
    const empty = document.createElement('div');
    empty.className = 'assignee-empty';
    empty.textContent = participants.length ? t('card_no_match') : t('card_no_assignees');
    nodes.assigneeList.append(empty);
    return;
  }

  visibleParticipants.forEach((participant, index) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'assignee-option' + (index + offset === activeRow ? ' active' : '');
    option.dataset.index = String(index);
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(participant === pickedAssignee));
    const mark = document.createElement('span');
    mark.className = 'assignee-mark';
    mark.textContent = '✓';
    const name = document.createElement('span');
    name.className = 'assignee-name';
    name.textContent = assigneeLabel(participant);
    option.append(mark, name);
    nodes.assigneeList.append(option);
  });
}

/** The menu is fixed: the side panel scrolls and would clip an absolute layer. */
function positionMenu(): void {
  const rect = nodes.assigneeBtn.getBoundingClientRect();
  const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16);
  nodes.assigneeMenu.style.width = `${width}px`;
  nodes.assigneeMenu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
  const below = window.innerHeight - rect.bottom - 12;
  const above = rect.top - 12;
  nodes.assigneeMenu.style.maxHeight = `${Math.max(140, Math.min(252, Math.max(below, above)))}px`;
  if (below >= 150 || below >= above) {
    nodes.assigneeMenu.style.top = `${rect.bottom + 6}px`;
    nodes.assigneeMenu.style.bottom = '';
  } else {
    nodes.assigneeMenu.style.top = '';
    nodes.assigneeMenu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
  }
}

/** Keeps the keyboard row visible; the menu caps at 252px, so long lists scroll. */
function scrollActiveIntoView(): void {
  const row = nodes.assigneeList.querySelector('.assignee-option.active') as HTMLElement | null;
  row?.scrollIntoView({ block: 'nearest' });
}

function openMenu(): void {
  if (nodes.assigneeMenu.hidden === false) return;
  nodes.assigneeSearch.value = '';
  activeRow = pickedAssignee ? Math.max(1, 1 + participants.indexOf(pickedAssignee)) : 0;
  renderOptions();
  nodes.assigneeMenu.hidden = false;
  nodes.assigneeBtn.setAttribute('aria-expanded', 'true');
  positionMenu();
  nodes.assigneeSearch.focus();
  nodes.assigneeSearch.select();
  scrollActiveIntoView();
}

function closeMenu(): void {
  if (nodes.assigneeMenu.hidden) return;
  nodes.assigneeMenu.hidden = true;
  nodes.assigneeBtn.setAttribute('aria-expanded', 'false');
}

function pick(participant: ParticipantRef | null): void {
  pickedAssignee = participant;
  nodes.assigneeValue.textContent = participant ? assigneeLabel(participant) : t('editor_unassigned');
  closeMenu();
  nodes.assigneeBtn.focus();
}

nodes.assigneeBtn.addEventListener('click', () => {
  if (nodes.assigneeMenu.hidden) openMenu();
  else closeMenu();
});

nodes.assigneeSearch.addEventListener('input', () => {
  activeRow = 0;
  renderOptions();
});

nodes.assigneeSearch.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const noneCount = nodes.assigneeSearch.value.trim() ? 0 : 1;
    const rowCount = visibleParticipants.length + noneCount;
    if (!rowCount) return;
    const step = event.key === 'ArrowDown' ? 1 : -1;
    activeRow = (activeRow + step + rowCount) % rowCount;
    renderOptions();
    scrollActiveIntoView();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    const noneCount = nodes.assigneeSearch.value.trim() ? 0 : 1;
    if (noneCount && activeRow === 0) {
      pick(null);
      return;
    }
    const participant = visibleParticipants[activeRow - noneCount];
    if (participant) pick(participant);
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
    nodes.assigneeBtn.focus();
  }
});

nodes.assigneeList.addEventListener('click', (event) => {
  const option = (event.target as Element | null)?.closest('.assignee-option') as HTMLElement | null;
  if (!option) return;
  if (option.dataset.none) {
    pick(null);
    return;
  }
  const participant = visibleParticipants[Number(option.dataset.index)];
  if (participant) pick(participant);
});

document.addEventListener('click', (event) => {
  if (nodes.assigneeMenu.hidden) return;
  if ((event.target as Element | null)?.closest('.assignee')) return;
  closeMenu();
});

window.addEventListener('resize', closeMenu);
document.querySelector('.side')?.addEventListener('scroll', closeMenu, { passive: true });

/**
 * Roster comes from zeus. A failure is surfaced next to the dropdown but never
 * blocks filing: an unassigned card is legal and stays the default.
 */
async function loadParticipants(): Promise<void> {
  const hint = nodes.assigneeHint;
  const fail = (message: string): void => {
    participants = [];
    hint.textContent = message;
    hint.dataset.state = 'err';
    renderOptions();
  };

  try {
    const result = (await chrome.runtime.sendMessage({ type: 'nudge.list-participants' })) as
      | { ok: boolean; participants?: ParticipantRef[]; error?: string }
      | undefined;
    if (!result?.ok) {
      fail(result?.error ?? t('editor_participants_failed'));
      return;
    }
    participants = result.participants ?? [];
    renderOptions();
    if (participants.length === 0) {
      hint.textContent = t('editor_no_participants');
      hint.dataset.state = 'ok';
      return;
    }
    hint.textContent = t('editor_count', [String(participants.length)]);
    hint.dataset.state = 'ok';
  } catch (error) {
    fail(String(error));
  }
}

function selectedAssignee(): ParticipantRef | null {
  return pickedAssignee;
}

/**
 * Write the annotated PNG into the Downloads folder and return its absolute
 * path. zeus has no artifact upload endpoint, so the path in the card body is
 * the only way the agent (same machine) can open the picture.
 */
async function saveShotLocally(dataUrl: string, capture: Capture): Promise<string | null> {
  if (!chrome.downloads) return null;
  let objectUrl: string | null = null;
  try {
    const blob = await (await fetch(dataUrl)).blob();
    objectUrl = URL.createObjectURL(blob);
    const id = await chrome.downloads.download({
      url: objectUrl,
      filename: `nudge/${shotFileName(capture.anchor.selector, capture.capturedAt)}`,
      saveAs: false,
    });
    for (let i = 0; i < 20; i += 1) {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === 'complete' && item.filename) return item.filename;
      if (item?.state === 'interrupted') return null;
      await new Promise((resolve) => window.setTimeout(resolve, 150));
    }
    return null;
  } catch {
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function submit(capture: Capture, cfg: Settings): Promise<void> {
  const note = nodes.note.value;
  const repo = cfg.defaultRepo.trim();
  nodes.file.disabled = true;

  setStatus(t('editor_saving'));
  const annotated = composeAnnotated();
  const shotPath = annotated ? await saveShotLocally(annotated, capture) : null;

  setStatus(t('editor_submitting'));
  const payload = {
    title: titleFor(capture, note),
    description: buildDescription(capture, note, repo, shotPath),
    acceptance: nodes.acceptance.value.trim(),
    assignee: selectedAssignee(),
  };

  try {
    const result = (await chrome.runtime.sendMessage({ type: 'nudge.create-card', payload })) as
      | { ok: boolean; id?: string; error?: string }
      | undefined;
    if (result?.ok) {
      const created = result.id
        ? shotPath
          ? t('editor_created', [result.id])
          : t('editor_created_noshot', [result.id])
        : '';
      setStatus(created, shotPath ? 'ok' : 'err');
      if (cfg.autoOpenBoard) {
        // Open only after the card exists: a failed create must never land the
        // user on an empty board wondering what happened.
        try {
          await chrome.tabs.create({ url: boardUrl(cfg.zeusBaseUrl) });
        } catch (error) {
          setStatus(t('editor_board_failed', [created, String(error)]), 'err');
        }
      }
    } else {
      setStatus(result?.error ?? t('editor_failed'), 'err');
      nodes.file.disabled = false;
    }
  } catch (error) {
    setStatus(String(error), 'err');
    nodes.file.disabled = false;
  }
}

nodes.file.addEventListener('click', () => {
  if (!current || !settings) return;
  void submit(current, settings);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(CAPTURE_KEY in changes)) return;
  const next = (changes[CAPTURE_KEY]?.newValue as Partial<Capture> | undefined) ?? null;
  if (current && next && next.capturedAt === current.capturedAt) return;
  render(next ? ({ ...next, annotations: next.annotations ?? [] } as Capture) : null);
});

/**
 * `?` arrives as `?` on a US layout, as `？` when an IME grabs the pair, and as
 * `Process` on some IMEs — the physical Shift+/ fallback keeps the sheet
 * reachable in all three cases.
 */
function isHelpKey(event: KeyboardEvent): boolean {
  return event.key === '?' || event.key === '？' || (event.code === 'Slash' && event.shiftKey);
}

function setHelp(open: boolean): void {
  helpOpen = open;
  nodes.help.hidden = !open;
  if (open) nodes.helpClose.focus();
  else (document.activeElement as HTMLElement | null)?.blur();
}

nodes.helpClose.addEventListener('click', () => setHelp(false));
nodes.helpBtn.addEventListener('click', () => setHelp(!helpOpen));
nodes.help.addEventListener('click', (event) => {
  if ((event.target as HTMLElement).hasAttribute('data-help-close')) setHelp(false);
});

async function init(): Promise<void> {
  applyI18n();
  // The empty state is the one place that teaches the shortcut, so it names the
  // binding that is live right now instead of the manifest suggestion.
  const shortcut = await pickerShortcut();
  nodes.empty.textContent = shortcut ? t('editor_empty', [shortcut]) : t('editor_empty_nokey');
  renderShortcutSheet(nodes.helpBody, shortcut, { editor: true });
  syncToolActive();
  syncZoom();
  syncFocus();
  settings = await loadSettings();
  render(await loadCapture());
  void loadParticipants();
}

void init();

export {};
