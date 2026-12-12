/**
 * Capture model, storage access and card-body builders shared by the popup and
 * the editor page. No DOM here: every function is pure or storage-only.
 */

import type { Annotation } from './annotate.js';

export interface Anchor {
  selector: string;
  tag: string;
  text: string;
  attrs: Record<string, string>;
  rect: { x: number; y: number; width: number; height: number };
  styles: Record<string, string>;
  component: { stack: string[]; source: { fileName: string; lineNumber: number } | null } | null;
}

export interface Capture {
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
  /** Picked in the in-page card; carried so the editor does not lose it. */
  assignee?: ParticipantRef | null;
  /** Annotated render for the card thumbnail; the raw screenshot stays clean. */
  preview?: string | null;
  screenshot: string | null;
  annotations: Annotation[];
  capturedAt: string;
}

export interface Settings {
  zeusBaseUrl: string;
  zeusToken: string;
  defaultRepo: string;
  /** Open the zeus board in a new tab once a card has been filed. */
  autoOpenBoard: boolean;
  /**
   * Skip the in-page card and open the full editor right after the pick.
   * Default false: the in-page card is the fast path, the editor is opt-in.
   */
  autoOpenEditor: boolean;
}

/** Mirror of zeus `ParticipantType` (zeus/src/board/model.ts). */
export const PARTICIPANT_TYPES = ['human', 'agent', 'role', 'team'] as const;

export type ParticipantType = (typeof PARTICIPANT_TYPES)[number];

/** Anything zeus can @-mention on a card. */
export interface ParticipantRef {
  type: ParticipantType;
  id: string;
  name: string;
}

/** Mirror of zeus `BoardStatus` (zeus/src/board/model.ts). */
export const BOARD_STATUSES = [
  'backlog',
  'todo',
  'in_progress',
  'in_review',
  'blocked',
  'done',
] as const;

export type BoardStatus = (typeof BOARD_STATUSES)[number];

/**
 * Fields zeus `CreateBoardTaskInput` actually reads. Everything else is dropped
 * silently, so nudge must never depend on it (repo and the screenshot path ride
 * inside `description` instead). Guarded by tests/card.test.js.
 */
export const CARD_FIELDS = [
  'title',
  'description',
  'acceptance',
  'status',
  'assignee',
  'origin',
  'dependsOn',
] as const;

/** What the editor hands to the service worker when filing a card. */
export interface CardPayload {
  title: string;
  description: string;
  acceptance: string;
  assignee: ParticipantRef | null;
}

/**
 * Request body for `POST /api/v1/board/tasks`.
 *
 * Status stays `backlog`: nudge files cards for later triage, and a card with
 * an assignee must not jump straight into `todo` just because zeus defaults it
 * that way. An empty assignee is omitted, keeping unassigned cards legal.
 */
export function buildCreateCardBody(payload: CardPayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    title: payload.title,
    description: payload.description,
    status: 'backlog' satisfies BoardStatus,
  };
  const acceptance = payload.acceptance.trim();
  if (acceptance) body.acceptance = acceptance;
  if (payload.assignee) {
    body.assignee = { type: payload.assignee.type, id: payload.assignee.id, name: payload.assignee.name };
  }
  return body;
}

export const SETTINGS_KEY = 'nudge.settings';
export const CAPTURE_KEY = 'nudge.lastCapture';

export const DEFAULTS: Settings = {
  zeusBaseUrl: 'http://127.0.0.1:8787',
  zeusToken: '',
  defaultRepo: '',
  autoOpenBoard: true,
  autoOpenEditor: false,
};

/**
 * Board page lives next to the API. zeus has no per-card deep link, so the tab
 * always lands on the board root.
 */
export function boardUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  return `${base || DEFAULTS.zeusBaseUrl}/board`;
}

/**
 * A stored capture is worth reopening only when it still carries the two things
 * the editor paints from: the anchor (selector panel) and the page (url and
 * viewport). A half-written or stale schema stays closed instead of opening a
 * blank canvas behind a live "resume" menu entry.
 */
export function isResumableCapture(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const capture = value as Partial<Capture>;
  return Boolean(capture.anchor && capture.page);
}

export async function loadCapture(): Promise<Capture | null> {
  const stored = (await chrome.storage.local.get([CAPTURE_KEY])) as Record<string, unknown>;
  const found = (stored[CAPTURE_KEY] as Partial<Capture> | undefined) ?? null;
  if (!found) return null;
  return { ...found, annotations: found.annotations ?? [] } as Capture;
}

export async function saveCapture(capture: Capture): Promise<void> {
  await chrome.storage.local.set({ [CAPTURE_KEY]: capture });
}

export async function loadSettings(): Promise<Settings> {
  const stored = (await chrome.storage.local.get([SETTINGS_KEY])) as Record<string, unknown>;
  return { ...DEFAULTS, ...((stored[SETTINGS_KEY] as Partial<Settings> | undefined) ?? {}) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

/**
 * Human-readable body: everything a reader needs to get to the same element.
 *
 * zeus drops unknown fields, so the annotated screenshot never travels with the
 * card. It is downloaded next to the user's Downloads folder instead and the
 * path is written here — the agent shares this machine and can open it.
 * Repository paths are reduced to a display label: the authoritative repo is
 * supplied by zeus when the card is run, and leaking an absolute checkout path
 * into the card causes agents to bypass their isolated worktree.
 */
export function buildDescription(
  capture: Capture,
  note: string,
  repo: string,
  screenshotPath?: string | null,
): string {
  const lines: string[] = [];
  const trimmed = note.trim();
  if (trimmed) lines.push(trimmed, '');

  lines.push('### 锚点');
  lines.push(`- 页面：${capture.page.url}`);
  lines.push(`- 元素：\`${capture.anchor.selector}\`（${capture.anchor.tag}）`);
  if (capture.anchor.text) lines.push(`- 文本：${capture.anchor.text}`);
  lines.push(
    `- 视口：${capture.page.viewport.width}×${capture.page.viewport.height} @${capture.page.dpr}x · ${capture.page.theme}`,
  );
  if (repo) {
    const repoLabel = repo.trim().split(/[\\/]+/).filter(Boolean).at(-1) || repo.trim();
    lines.push(`- repo：${repoLabel}`);
  }
  lines.push('- 执行约束：只修改 zeus 当前隔离 worktree；不要 cd 到卡片中的任何宿主绝对路径。');

  if (screenshotPath) {
    lines.push('', '### 截图');
    lines.push(screenshotPath);
  }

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

/** File name inside the Downloads folder: `<stamp>-<selector slug>.png`. */
export function shotFileName(selector: string, capturedAt: string): string {
  const slug =
    selector
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'element';
  const at = new Date(capturedAt);
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = Number.isNaN(at.getTime())
    ? 'unknown'
    : `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `${stamp}-${slug}.png`;
}

/** Card title: first line of the note, else the element text, else its selector. */
export function titleFor(capture: Capture, note: string): string {
  const first = note.trim().split('\n')[0] ?? '';
  const base = first || capture.anchor.text.slice(0, 40) || capture.anchor.selector;
  return base.length > 72 ? base.slice(0, 72) : base;
}

/**
 * Payload for the in-page annotator. Shares titleFor/buildDescription with the
 * editor so both entry points submit the same card shape.
 */
export function buildInlineCard(
  capture: Capture,
  note: string,
  acceptance: string,
  assignee: ParticipantRef | null,
  repo: string,
  screenshotPath?: string | null,
): CardPayload {
  return {
    title: titleFor(capture, note),
    description: buildDescription(capture, note, repo, screenshotPath),
    acceptance: acceptance.trim(),
    assignee,
  };
}
