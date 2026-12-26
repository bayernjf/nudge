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
  /**
   * Stable idempotency key for the one card this capture becomes. Minted when
   * the capture is created; retries from the in-page card or the editor reuse
   * it so an ambiguous network failure never files a duplicate card.
   */
  clientRef?: string;
}

/** Mint a per-capture idempotency key for `POST /api/v1/board/tasks`. */
export function newClientRef(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `nudge-${uuid}`;
  return `nudge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export interface Settings {
  zeusBaseUrl: string;
  zeusToken: string;
  /** Open the zeus board in a new tab once a card has been filed. */
  autoOpenBoard: boolean;
  /**
   * Skip the in-page card and open the full editor right after the pick.
   * Default false: the in-page card is the fast path, the editor is opt-in.
   */
  autoOpenEditor: boolean;
  /**
   * Dispatch the card right after it is filed, so "pick → card → run" is one
   * gesture instead of three. Needs repo + assignee on the card; without either
   * it silently degrades to filing only, which is what the UI already enforces.
   */
  autorunAfterCreate: boolean;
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
 * silently, so nudge must never depend on it (the screenshot path rides inside
 * `description` instead). Guarded by tests/card.test.js.
 */
export const CARD_FIELDS = [
  'title',
  'description',
  'acceptance',
  'repo',
  'status',
  'assignee',
  'origin',
  'dependsOn',
  // Phase-2 field: zeus reads it, nudge does not send it (cards land in the
  // default org). Listed so the cross-repo drift test stays exact.
  'organizationId',
  // MCP second batch: zeus reads an optional per-org idempotency key. Nudge
  // sends one per capture so retries replay the same card instead of filing a
  // duplicate.
  'clientRef',
] as const;

/** What the editor hands to the service worker when filing a card. */
export interface CardPayload {
  title: string;
  description: string;
  acceptance: string;
  assignee: ParticipantRef | null;
  /** Chosen repo path; also mirrored into the description for the agent. */
  repo?: string;
  /** Per-capture idempotency key; see `Capture.clientRef`. */
  clientRef?: string;
  /**
   * Explicit per-card intent from the host's checkbox. Omitted means "follow
   * Settings.autorunAfterCreate" for older callers. Never sent to zeus.
   */
  autorun?: boolean;
}

/**
 * Request body for `POST /api/v1/board/tasks`.
 *
 * Status is omitted on purpose: zeus decides it as `assignee ? 'todo' :
 * 'backlog'` (service.ts:89). Pinning `backlog` here used to override that, so
 * a card given to an agent still needed a manual move before it could run.
 * An empty assignee is omitted, keeping unassigned cards legal.
 */
export function buildCreateCardBody(payload: CardPayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    title: payload.title,
    description: payload.description,
  };
  const acceptance = payload.acceptance.trim();
  if (acceptance) body.acceptance = acceptance;
  if (payload.repo) body.repo = payload.repo;
  const clientRef = payload.clientRef?.trim();
  if (clientRef) body.clientRef = clientRef;
  if (payload.assignee) {
    body.assignee = { type: payload.assignee.type, id: payload.assignee.id, name: payload.assignee.name };
  }
  return body;
}

/**
 * A replayed create (`duplicate: true`) must not dispatch a second run when
 * the first attempt already started one. Only a card that is still waiting in
 * todo/backlog with no execution is safe to auto-run on retry.
 */
export function shouldAutorunDuplicate(task: {
  status?: string;
  execution?: unknown;
}): boolean {
  if (task.execution) return false;
  return task.status === 'todo' || task.status === 'backlog';
}

/**
 * Whether the worker should dispatch right after creating the card. An assignee
 * is required for a run, and an explicit per-card choice wins over the saved
 * default so one-off "file only" or "dispatch now" gestures behave as clicked.
 */
export function shouldAutorun(
  settings: Pick<Settings, 'autorunAfterCreate'>,
  payload: Pick<CardPayload, 'autorun' | 'assignee'>,
): boolean {
  if (!payload.assignee) return false;
  return payload.autorun ?? settings.autorunAfterCreate;
}

export const SETTINGS_KEY = 'nudge.settings';
export const CAPTURE_KEY = 'nudge.lastCapture';

export const DEFAULTS: Settings = {
  zeusBaseUrl: 'http://127.0.0.1:8787',
  zeusToken: '',
  autoOpenBoard: true,
  autoOpenEditor: false,
  autorunAfterCreate: true,
};

/**
 * One row of `GET /api/v1/apollo/repos` (zeus owns `ZEUS_WORKSPACE_ALLOWED_REPOS`).
 * A path that does not exist still comes back, flagged, instead of vanishing.
 */
export interface RepoDescriptor {
  path: string;
  name: string;
  exists: boolean;
  branch: string | null;
  head: string | null;
  dirty: boolean | null;
  detail: string;
}

/**
 * The last repo the user filed a card with. One path, not a list: the list is
 * zeus's job, this is only a convenience default for the next card.
 */
export const LAST_REPO_KEY = 'nudge.lastRepo';

/**
 * Preselect the previous pick only while it is still offered. A repo removed
 * from `ZEUS_WORKSPACE_ALLOWED_REPOS`, or a path that no longer exists, must not
 * come back as a silent default — that is exactly how the old local list rotted.
 */
export function initialRepo(last: string | null | undefined, repos: readonly RepoDescriptor[]): string {
  const path = (last ?? '').trim();
  if (!path) return '';
  return repos.some((repo) => repo.exists && repo.path === path) ? path : '';
}

/** The repo allow-list lives on zeus; nudge keeps no copy of its own. */
export function reposUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  return `${base || DEFAULTS.zeusBaseUrl}/api/v1/apollo/repos`;
}

/**
 * Read the allow-list. Kept free of chrome.* so the worker and the tests share
 * one implementation: a URL built here, a bearer header, a shape check.
 */
export interface ReposReadResult {
  ok: boolean;
  repos?: RepoDescriptor[];
  code?: 'unreachable' | 'http';
  status?: number;
  detail?: string;
}

export async function readRepos(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ReposReadResult> {
  let response: Response;
  try {
    response = await fetchImpl(reposUrl(baseUrl), { headers: { authorization: `Bearer ${token}` } });
  } catch (error) {
    return { ok: false, code: 'unreachable', detail: String(error) };
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return { ok: false, code: 'http', status: response.status, detail: text };
  }
  const data = (await response.json().catch(() => ({}))) as { repos?: unknown };
  return { ok: true, repos: Array.isArray(data.repos) ? (data.repos as RepoDescriptor[]) : [] };
}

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

/**
 * zeus used to listen on 8790 until the 2026-12-15 port realignment; 8790 is
 * model-hub's block, zeus' own is 8780-8789 and it now serves 8787. A saved
 * base URL pointing at loopback:8790 can only be that stale value, so it is
 * migrated on read — otherwise every card creation fails with "connection
 * refused" and the fix (edit the settings page) is not obvious from the error.
 */
export const LEGACY_ZEUS_PORT = '8790';

/**
 * Rewrites a loopback base URL on the retired 8790 to the current default port
 * and returns it; returns `null` when there is nothing to migrate. Non-loopback
 * hosts are left alone on purpose: 8790 there means something we do not know.
 */
export function migrateLegacyZeusBaseUrl(raw: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  const loopback =
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === 'localhost' ||
    parsed.hostname === '[::1]' ||
    parsed.hostname === '::1';
  if (!loopback || parsed.port !== LEGACY_ZEUS_PORT) return null;
  parsed.port = new URL(DEFAULTS.zeusBaseUrl).port;
  return parsed.toString().replace(/\/+$/, '');
}

export async function loadSettings(): Promise<Settings> {
  const stored = (await chrome.storage.local.get([SETTINGS_KEY])) as Record<string, unknown>;
  // Legacy rows still carry `repos`/`defaultRepo`; they are ignored on read and
  // dropped on the next save, now that zeus owns the allow-list.
  const persisted = (stored[SETTINGS_KEY] as Partial<Settings> | undefined) ?? {};
  const settings: Settings = { ...DEFAULTS, ...persisted };
  const migrated = migrateLegacyZeusBaseUrl(settings.zeusBaseUrl);
  if (migrated) {
    settings.zeusBaseUrl = migrated;
    // Write back so the options page shows the value actually in use and the
    // rewrite happens once per install instead of on every read.
    await chrome.storage.local.set({ [SETTINGS_KEY]: { ...persisted, zeusBaseUrl: migrated } });
  }
  return settings;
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
 *
 * The body is read by both people and agents, so its headings follow the
 * extension UI language instead of being pinned to Chinese. zeus stores the
 * string as-is, which makes this the only place the language can be chosen.
 */
export interface DescriptionLabels {
  /** Section headings, in the order an agent reads them. */
  locate: string;
  evidence: string;
  reference: string;
  scope: string;
  page: string;
  element: string;
  text: string;
  viewport: string;
  repo: string;
  constraint: string;
  /** How the run hands its work back: zeus merges the worktree commit on approval. */
  commit: string;
  screenshot: string;
  readOnly: string;
  component: string;
  source: string;
  styles: string;
  /** Colon after a label; full width reads better beside CJK. */
  sep: string;
  /** Parentheses around the tag name. */
  paren: [string, string];
}

export const DESCRIPTION_LABELS_ZH: DescriptionLabels = {
  locate: '定位',
  evidence: '证据',
  reference: '参考',
  scope: '约束',
  page: '页面',
  element: '元素',
  text: '文本',
  viewport: '视口',
  repo: '仓库',
  constraint:
    '只修改 zeus 当前隔离 worktree。除「证据」里那张截图外，不要 cd 或改写任何宿主路径——那张图是只读参考，按绝对路径直接打开即可。',
  commit: '改完在工作区内 git add -A && git commit；不要 push、不要切分支，zeus 审核通过后会把这次 commit 合回目标分支。',
  screenshot: '截图',
  readOnly: '只读，按此绝对路径直接打开看图，不要 cd 进去',
  component: '组件',
  source: '源码',
  styles: '计算样式',
  sep: '：',
  paren: ['（', '）'],
};

export const DESCRIPTION_LABELS_EN: DescriptionLabels = {
  locate: 'Where',
  evidence: 'Evidence',
  reference: 'Reference',
  scope: 'Scope',
  page: 'Page',
  element: 'Element',
  text: 'Text',
  viewport: 'Viewport',
  repo: 'Repo',
  constraint:
    'Change only the current isolated zeus worktree. Apart from the screenshot under Evidence, do not cd into or rewrite any host path — that image is a read-only reference you open by absolute path.',
  commit:
    'Commit your work inside the workspace (git add -A && git commit); do not push or switch branches — zeus merges that commit into the target branch once the run is reviewed.',
  screenshot: 'Screenshot',
  readOnly: 'read-only — open this absolute path directly, do not cd into it',
  component: 'Components',
  source: 'Source',
  styles: 'Computed styles',
  sep: ': ',
  /** Leading space so the tag does not collide with the closing backtick. */
  paren: [' (', ')'],
};

/** Last path segment: the folder name people recognise as "the repo". */
export function repoBase(path: string): string {
  return path.trim().split(/[\\/]+/).filter(Boolean).at(-1) || path.trim();
}

export function descriptionLabels(locale: string): DescriptionLabels {
  return /^zh/i.test(locale) ? DESCRIPTION_LABELS_ZH : DESCRIPTION_LABELS_EN;
}

export function buildDescription(
  capture: Capture,
  note: string,
  repo: string,
  screenshotPath?: string | null,
  labels: DescriptionLabels = DESCRIPTION_LABELS_ZH,
): string {
  const lines: string[] = [];
  const trimmed = note.trim();
  if (trimmed) lines.push(trimmed, '');

  lines.push(`## ${labels.locate}`);
  lines.push(`- ${labels.page}${labels.sep}${capture.page.url}`);
  lines.push(
    `- ${labels.element}${labels.sep}\`${capture.anchor.selector}\`${labels.paren[0]}${capture.anchor.tag}${labels.paren[1]}`,
  );
  const text = capture.anchor.text.replace(/\s+/g, ' ').trim();
  if (text) lines.push(`- ${labels.text}${labels.sep}${text}`);
  lines.push(
    `- ${labels.viewport}${labels.sep}${capture.page.viewport.width}×${capture.page.viewport.height} @${capture.page.dpr}x · ${capture.page.theme}`,
  );
  if (repo.trim()) lines.push(`- ${labels.repo}${labels.sep}${repoBase(repo)}`);

  if (screenshotPath) {
    lines.push('', `## ${labels.evidence}`);
    lines.push(
      `- ${labels.screenshot}${labels.paren[0]}${labels.readOnly}${labels.paren[1]}${labels.sep}\`${screenshotPath}\``,
    );
  }

  const component = capture.anchor.component;
  const reference: string[] = [];
  if (component && component.stack.length > 0) {
    reference.push(`- ${labels.component}${labels.sep}${component.stack.slice(0, 6).join(' ← ')}`);
  }
  if (component?.source) {
    reference.push(
      `- ${labels.source}${labels.sep}${component.source.fileName}:${component.source.lineNumber}`,
    );
  }
  const styles = Object.entries(capture.anchor.styles);
  if (styles.length > 0) {
    const pairs = styles.map(([key, value]) => `${key}: ${value}`).join('; ');
    reference.push(`- ${labels.styles}${labels.sep}${pairs}`);
  }
  if (reference.length > 0) lines.push('', `## ${labels.reference}`, ...reference);

  lines.push('', `## ${labels.scope}`, `- ${labels.constraint}`, `- ${labels.commit}`);

  return lines.join('\n');
}

/**
 * Chrome refuses `captureVisibleTab` unless the user just invoked the
 * extension (activeTab) or the manifest carries `<all_urls>`. The message it
 * throws is a permission sentence that names neither cause nor cure, so the
 * caller swaps in an instruction the user can act on.
 */
export function isActiveTabDenied(raw: string): boolean {
  return /activeTab|<all_urls>|permission is required/i.test(raw);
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
  labels: DescriptionLabels = DESCRIPTION_LABELS_ZH,
): CardPayload {
  return {
    title: titleFor(capture, note),
    description: buildDescription(capture, note, repo, screenshotPath, labels),
    acceptance: acceptance.trim(),
    assignee,
    ...(repo.trim() ? { repo: repo.trim() } : {}),
    ...(capture.clientRef ? { clientRef: capture.clientRef } : {}),
  };
}
