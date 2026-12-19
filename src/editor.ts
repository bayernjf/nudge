/**
 * Full-page annotation editor. The popup only captures; this page is where the
 * screenshot is big enough to actually aim at a 40px button.
 */

import { mountAssigneeCombo, type AssigneeCombo } from './assignee-combo.js';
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
  descriptionLabels,
  initialRepo,
  LAST_REPO_KEY,
  loadCapture,
  loadSettings,
  newClientRef,
  saveCapture,
  shotFileName,
  titleFor,
  type Capture,
  type ParticipantRef,
  type RepoDescriptor,
  type Settings,
} from './capture.js';
import { applyI18n, pickerShortcut, t } from './i18n.js';
import { renderShortcutSheet } from './shortcuts.js';

type Tool = 'rect' | 'arrow' | 'text';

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
  assignee: el<HTMLElement>('assignee'),
  assigneeHint: el<HTMLElement>('assigneeHint'),
  repo: el<HTMLElement>('repo'),
  repoHint: el<HTMLElement>('repoHint'),
  autorun: el<HTMLInputElement>('autorun'),
  autorunHint: el<HTMLElement>('autorunHint'),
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
let tool: Tool = 'rect';
let draft: Annotation | null = null;
let drawing = false;
let draftStart = { x: 0, y: 0 };
let textPos: { x: number; y: number } | null = null;
let selected = -1;
let helpOpen = false;
let autorunIntent = true;
let moving: { index: number; start: { x: number; y: number }; orig: Annotation } | null = null;
let resizing:
  | {
      index: number;
      corner: 'nw' | 'ne' | 'sw' | 'se';
      start: { x: number; y: number };
      orig: { x: number; y: number; w: number; h: number };
    }
  | null = null;

function setStatus(text: string, kind: 'ok' | 'err' | '' = '', showBoardLink = false): void {
  nodes.status.textContent = '';
  if (text) nodes.status.append(document.createTextNode(text));
  if (showBoardLink) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'status-link';
    link.textContent = t('card_open_board');
    link.addEventListener('click', () => {
      void chrome.runtime.sendMessage({ type: 'nudge.open-board' });
    });
    nodes.status.append(link);
  }
  nodes.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function lineWidth(canvas: HTMLCanvasElement): number {
  return Math.max(2, canvas.width * 0.004);
}

function fontSize(canvas: HTMLCanvasElement): number {
  return Math.max(14, canvas.height * 0.022);
}

const ANNOTATE_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';

function textFont(canvas: HTMLCanvasElement): string {
  return `600 ${fontSize(canvas)}px ${ANNOTATE_FAMILY}`;
}

/**
 * Where the visible glyphs sit relative to the anchor. Canvas `textBaseline =
 * 'top'` pins the em square, but CJK ink starts a little lower and right of it,
 * which made a click read as a bottom-right anchor. One CJK sample keeps every
 * label on the same offset instead of nudging each string by its own side
 * bearing.
 */
function inkBox(size: number): { ascent: number; fontAscent: number; left: number } {
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return { ascent: size * 0.86, fontAscent: size * 0.9, left: 0 };
  probe.font = `600 ${size}px ${ANNOTATE_FAMILY}`;
  const metrics = probe.measureText('汉');
  return {
    ascent: metrics.actualBoundingBoxAscent,
    fontAscent: metrics.fontBoundingBoxAscent ?? size * 0.9,
    left: metrics.actualBoundingBoxLeft,
  };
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
  const ink = inkBox(size);
  ctx.font = textFont(canvas);
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = Math.max(3, size * 0.25);
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(a.text, a.x + ink.left, a.y + ink.ascent);
  ctx.fillStyle = a.color;
  ctx.fillText(a.text, a.x + ink.left, a.y + ink.ascent);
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

/**
 * Outline the element the picker grabbed. A full-page screenshot gives no clue
 * which pixel the card is about, so the editor draws the anchor box as an
 * overlay; it stays out of `composeAnnotated` so exports only carry what the
 * user drew.
 */
function drawAnchor(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  const capture = current;
  const rect = capture?.anchor?.rect;
  if (!capture || !rect) return;
  const dpr = capture.page.dpr || 1;
  const x = rect.x * dpr;
  const y = rect.y * dpr;
  const w = Math.max(2, rect.width * dpr);
  const h = Math.max(2, rect.height * dpr);
  const unit = Math.max(1.5, canvas.width * 0.0015);
  ctx.save();
  ctx.setLineDash([unit * 5, unit * 3.5]);
  ctx.strokeStyle = 'rgba(6, 10, 18, 0.6)';
  ctx.lineWidth = unit * 2.6;
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([unit * 5, unit * 3.5]);
  ctx.strokeStyle = '#6f96ff';
  ctx.lineWidth = unit;
  ctx.strokeRect(x, y, w, h);
  ctx.restore();

  const size = Math.max(11, canvas.width * 0.0115);
  const label = `${capture.anchor.tag} · ${Math.round(rect.width)}×${Math.round(rect.height)}`;
  ctx.font = `600 ${size}px ${ANNOTATE_FAMILY}`;
  const textWidth = ctx.measureText(label).width;
  const padX = size * 0.5;
  const padY = size * 0.34;
  const boxW = textWidth + padX * 2;
  const boxH = size + padY * 2;
  const above = y - boxH - size * 0.4 >= 0;
  const boxY = above ? y - boxH - size * 0.4 : y + size * 0.4;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, boxY, boxW, boxH, size * 0.4);
  else ctx.rect(x, boxY, boxW, boxH);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(111, 150, 255, 0.8)';
  ctx.lineWidth = Math.max(1, unit * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#dbe4ff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(label, x + padX, boxY + padY + size * 0.82);
  ctx.restore();
}

function renderBoard(): void {
  const ctx = nodes.board.getContext('2d');
  if (!ctx || !baseImage) return;
  ctx.clearRect(0, 0, nodes.board.width, nodes.board.height);
  ctx.drawImage(baseImage, 0, 0);
  drawAnchor(ctx, nodes.board);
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
  nodes.board.style.cursor = 'crosshair';
}

function cancelText(): void {
  textPos = null;
  nodes.textInput.hidden = true;
}

async function persist(): Promise<void> {
  if (!current) return;
  current.note = nodes.note.value;
  current.acceptance = nodes.acceptance.value;
  try {
    await saveCapture(current);
  } catch {
    // Autosave is best-effort; the close path reports a failed write.
  }
  // The assignee lives in the combobox, not on `current`; keep it in the draft.
  await persistDraft(false);
}

function render(capture: Capture | null): void {
  current = capture;
  cancelText();
  draft = null;
  drawing = false;

  if (!capture) {
    nodes.empty.hidden = false;
    nodes.file.disabled = true;
    nodes.file.textContent = t('editor_file');
    nodes.note.value = '';
    nodes.acceptance.value = '';
    syncAutorun();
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
  combo?.select(capture.assignee ?? null, { focus: false });
  nodes.file.disabled = false;
  nodes.file.textContent = t('editor_file');
  syncAutorun();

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
  const size = fontSize(nodes.board) * scale;
  nodes.textInput.style.fontSize = `${size}px`;
  nodes.textInput.style.lineHeight = '1.2';
  const cs = getComputedStyle(nodes.textInput);
  const padX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0);
  const padY = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
  // The frame's content box sits on the click; the committed label is drawn
  // with the same ink offset, so typing and the finished annotation agree.
  nodes.textInput.style.left = `${left - padX}px`;
  nodes.textInput.style.top = `${top - padY}px`;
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
    nodes.board.style.cursor = 'crosshair';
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
    if (next === 'rect' || next === 'arrow' || next === 'text') {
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

nodes.close.addEventListener('click', () => {
  void (async () => {
    const saved = await persistDraft(true);
    if (!saved) {
      // Keep the tab: the draft lives in these fields and closing would drop
      // it for good, while storage still holds the older copy.
      setStatus(t('editor_save_failed'), 'err');
      return;
    }
    await syncSourcePage();
    window.close();
  })();
});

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
  if (key === 'r' || key === 'a' || key === 't') {
    tool = key === 'r' ? 'rect' : key === 'a' ? 'arrow' : 'text';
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

let combo: AssigneeCombo<ParticipantRef> | null = null;
/** The repo picker speaks the same shape as the assignee one. */
interface RepoOption {
  type: string;
  id: string;
  name: string;
  branch: string | null;
  dirty: boolean | null;
}
let repoCombo: AssigneeCombo<RepoOption> | null = null;
/**
 * Repo picked on this card. Deliberately empty until the user chooses one: a
 * card with no repo cannot run, and pre-picking the first entry turned "did you
 * mean this repo?" into a silent default.
 */
let chosenRepo = '';

function repoLabel(repo: RepoDescriptor): string {
  const branch = repo.branch ? ` · ${repo.branch}` : '';
  return `${repo.name}${branch}${repo.dirty ? ' · 有未提交改动' : ''}`;
}

function repoOption(repo: RepoDescriptor): RepoOption {
  return {
    type: 'repo',
    id: repo.path,
    name: repoLabel(repo),
    branch: repo.branch,
    dirty: repo.dirty,
  };
}

function mountRepoCombo(): void {
  repoCombo = mountAssigneeCombo<RepoOption>(nodes.repo, {
    texts: {
      search: t('card_repo_search'),
      noMatch: t('card_no_match'),
      empty: t('card_no_repos'),
      clear: t('card_repo_none'),
      placeholder: t('card_repo_placeholder'),
      loading: t('card_repo_loading'),
      count: (total) => t('card_count', [String(total)]),
      none: t('card_none'),
    },
    label: (repo) => repo.name,
    hint: nodes.repoHint,
    ariaLabel: t('editor_field_repo'),
    onChange: (picked) => {
      chosenRepo = picked?.id ?? '';
      // Remembering is a convenience, never a source of truth: the next open
      // still re-reads the allow-list before honouring this path.
      if (picked) void chrome.storage.local.set({ [LAST_REPO_KEY]: picked.id });
      else void chrome.storage.local.remove(LAST_REPO_KEY);
    },
  });
  void loadRepos();
}

/**
 * Ask the worker for zeus's allow-list. Nothing is cached locally: a repo that
 * was removed from `ZEUS_WORKSPACE_ALLOWED_REPOS` must disappear from the picker
 * on the next open, and an unreachable zeus must be visible rather than papered
 * over with a stale list.
 */
async function loadRepos(): Promise<void> {
  if (!repoCombo) return;
  try {
    const result = (await chrome.runtime.sendMessage({ type: 'nudge.list-repos' })) as
      | { ok?: boolean; repos?: RepoDescriptor[] }
      | undefined;
    if (!result?.ok) {
      repoCombo.setStatus('error', t('card_repo_error'));
      repoCombo.setHint(t('card_repo_error'));
      return;
    }
    const available = (result.repos ?? []).filter((repo) => repo.exists);
    repoCombo.setParticipants(available.map(repoOption));
    const last = (await chrome.storage.local.get([LAST_REPO_KEY]))[LAST_REPO_KEY] as string | undefined;
    const initial = initialRepo(last, available);
    if (last && !initial) void chrome.storage.local.remove(LAST_REPO_KEY);
    if (initial) {
      const found = available.find((repo) => repo.path === initial);
      if (found) {
        repoCombo.select(repoOption(found), { focus: false });
        chosenRepo = initial;
      }
    }
    repoCombo.setHint(available.length > 0 ? t('card_repo_hint') : t('card_repo_empty_hint'));
  } catch {
    repoCombo.setStatus('error', t('card_repo_error'));
    repoCombo.setHint(t('card_repo_error'));
  }
}

function mountCombo(): void {
  combo = mountAssigneeCombo(nodes.assignee, {
    texts: {
      search: t('card_search_ph'),
      noMatch: t('card_no_match'),
      empty: t('card_no_assignees'),
      clear: t('editor_unassigned'),
      loading: t('editor_assignee_loading'),
      count: (total) => t('editor_count', [String(total)]),
      none: t('editor_no_participants'),
    },
    hint: nodes.assigneeHint,
    ariaLabel: t('editor_field_assignee'),
    onChange: () => syncAutorun(),
  });
}

/**
 * Roster comes from zeus. A failure is surfaced next to the dropdown but never
 * blocks filing: an unassigned card is legal and stays the default.
 */
async function loadParticipants(): Promise<void> {
  if (!combo) return;
  const hint = nodes.assigneeHint;
  try {
    const result = (await chrome.runtime.sendMessage({ type: 'nudge.list-participants' })) as
      | { ok: boolean; participants?: ParticipantRef[]; error?: string }
      | undefined;
    if (!result?.ok) {
      combo.setStatus('error', result?.error ?? t('editor_participants_failed'));
      combo.setHint(result?.error ?? t('editor_participants_failed'));
      hint.dataset.state = 'err';
      return;
    }
    combo.setParticipants(result.participants ?? []);
    syncAutorun();
    hint.dataset.state = 'ok';
  } catch (error) {
    combo.setStatus('error', String(error));
    combo.setHint(String(error));
    hint.dataset.state = 'err';
  }
}

function selectedAssignee(): ParticipantRef | null {
  return combo?.selected() ?? null;
}

function syncAutorun(): void {
  const can = Boolean(selectedAssignee());
  nodes.autorun.disabled = !can;
  nodes.autorun.checked = autorunIntent;
  nodes.autorunHint.textContent = !can
    ? t('card_autorun_disabled')
    : autorunIntent
      ? t('card_autorun_on')
      : t('card_autorun_off');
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

/**
 * Write the editor state back onto the capture. Closing the tab is what tells
 * the page to bring its card back, so the draft has to survive the close; the
 * raw screenshot stays clean and the annotated render rides in `preview`.
 */
async function persistDraft(includePreview: boolean): Promise<boolean> {
  const capture = current;
  if (!capture) return false;
  const next: Capture = {
    ...capture,
    note: nodes.note.value,
    acceptance: nodes.acceptance.value,
    assignee: selectedAssignee(),
    annotations: [...capture.annotations],
  };
  if (includePreview) {
    const composed = composeAnnotated();
    if (composed) next.preview = composed;
  }
  try {
    await chrome.storage.local.set({ 'nudge.lastCapture': next });
    return true;
  } catch {
    // Never report success here: the caller would then push the stale copy
    // from storage back onto the card and silently undo the edit.
    return false;
  }
}

/**
 * Tell the page we came from to refresh its card with the state just persisted.
 * The background also does this on tab close; doing it here first means the tab
 * the user lands on is already up to date, even if that announcement is missed.
 */
async function syncSourcePage(): Promise<void> {
  try {
    const me = await chrome.tabs.getCurrent();
    if (me?.id === undefined) return;
    const stored = (await chrome.storage.session.get('nudge.editorSource'))['nudge.editorSource'] as
      | Record<string, number>
      | undefined;
    const source = stored?.[String(me.id)];
    if (source === undefined) return;
    await chrome.tabs.sendMessage(source, { type: 'nudge.sync-card' });
  } catch {
    // The background announces the same sync when this tab goes away.
  }
}

async function submit(capture: Capture, cfg: Settings): Promise<void> {
  const note = nodes.note.value;
  if (!note.trim()) {
    setStatus(t('card_pick_first'), 'err');
    nodes.note.focus();
    return;
  }
  const repo = chosenRepo.trim();
  if (!repo) {
    setStatus(t('card_repo_required'), 'err');
    repoCombo?.button.focus();
    return;
  }
  const assignee = selectedAssignee();
  const autorun = Boolean(assignee) && nodes.autorun.checked;
  nodes.file.disabled = true;
  nodes.file.textContent = t('card_creating');

  setStatus(t('editor_saving'));
  const annotated = composeAnnotated();
  const shotPath = annotated ? await saveShotLocally(annotated, capture) : null;

  setStatus(t('card_creating'));
  const payload = {
    title: titleFor(capture, note),
    description: buildDescription(
      capture,
      note,
      repo,
      shotPath,
      descriptionLabels(chrome.i18n.getUILanguage()),
    ),
    acceptance: nodes.acceptance.value.trim(),
    assignee,
    ...(repo ? { repo } : {}),
    ...(capture.clientRef ? { clientRef: capture.clientRef } : {}),
    autorun,
  };

  try {
    const result = (await chrome.runtime.sendMessage({ type: 'nudge.create-card', payload })) as
      | { ok: boolean; id?: string; error?: string; started?: boolean; startError?: string }
      | undefined;
    if (result?.ok) {
      const id = result.id ?? '';
      let created = result.id
        ? shotPath
          ? t('card_created_shot', [id])
          : t('card_created_noshot', [id])
        : '';
      let createdKind: 'ok' | 'err' = 'ok';
      if (result.started) {
        created += t('card_autostart_ok');
      } else if (result.startError) {
        created += t('card_autostart_failed', [result.startError]);
        createdKind = 'err';
      }
      nodes.file.textContent = t('card_created_btn');
      setStatus(created, createdKind, Boolean(result.id));
      if (cfg.autoOpenBoard) {
        // Open only after the card exists: a failed create must never land the
        // user on an empty board wondering what happened.
        try {
          await chrome.tabs.create({ url: boardUrl(cfg.zeusBaseUrl) });
        } catch (error) {
          setStatus(t('editor_board_failed', [created, String(error)]), 'err', Boolean(result.id));
        }
      }
    } else {
      setStatus(result?.error ?? t('card_failed'), 'err');
      nodes.file.disabled = false;
      nodes.file.textContent = t('editor_file');
    }
  } catch (error) {
    setStatus(String(error), 'err');
    nodes.file.disabled = false;
    nodes.file.textContent = t('editor_file');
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
  autorunIntent = settings.autorunAfterCreate;
  // The combobox must exist before the capture is rendered: the card may have
  // staged an assignee and the dropdown is the only place that can show it.
  mountCombo();
  mountRepoCombo();
  let capture = await loadCapture();
  if (capture && !capture.clientRef) {
    capture = { ...capture, clientRef: newClientRef() };
    await saveCapture(capture);
  }
  render(capture);
  nodes.autorun.addEventListener('change', () => {
    autorunIntent = nodes.autorun.checked;
    syncAutorun();
  });
  void loadParticipants();
}

void init();

export {};
