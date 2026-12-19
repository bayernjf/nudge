/**
 * nudge service worker.
 *
 * Four jobs only:
 *   1. inject the picker into the active tab (toolbar click, command, menu);
 *   2. turn a capture into a zeus board card (in-page card or full editor);
 *   3. list the assignable participants for the assignee dropdown;
 *   4. keep the screenshot next to the user's Downloads so the agent can open it.
 *
 * Everything else — the board, the roster, the acceptance flow — lives in zeus.
 * nudge is a filing front-end, not a tracker.
 */

import { pickerShortcut, t } from './i18n.js';
import {
  buildCreateCardBody,
  boardUrl,
  isActiveTabDenied,
  buildInlineCard,
  CAPTURE_KEY,
  descriptionLabels,
  isResumableCapture,
  loadCapture,
  loadSettings,
  newClientRef,
  saveCapture,
  readRepos,
  shouldAutorun,
  shouldAutorunDuplicate,
  shotFileName,
  type CardPayload,
  type Capture,
  type ParticipantRef,
  type RepoDescriptor,
} from './capture.js';

/** Inject the MAIN-world probe first, then the picker shim. */
async function startPicker(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['injected-main.js'],
    world: 'MAIN',
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content-boot.js'],
  });
}

async function activeTab(): Promise<chrome.tabs.Tab | null> {
  // A service worker has no current window, so `currentWindow: true` matches
  // nothing. Query active tabs across all windows; prefer an http(s) page over
  // chrome:// / devtools:// internal tabs.
  const tabs = await chrome.tabs.query({ active: true });
  return tabs.find((t) => /^https?:/i.test(t.url ?? '')) ?? tabs[0] ?? null;
}

async function activeTabId(): Promise<number | null> {
  const tab = await activeTab();
  return typeof tab?.id === 'number' ? tab.id : null;
}

/**
 * Keep the toolbar tooltip honest: it names the shortcut that is actually
 * bound right now. Users can rebind or unbind it at chrome://extensions/shortcuts,
 * so the manifest default must never be the sole source of that string.
 */
async function syncActionTitle(): Promise<void> {
  try {
    const shortcut = await pickerShortcut();
    const label = t('action_title');
    await chrome.action.setTitle({ title: shortcut ? `nudge · ${label} (${shortcut})` : `nudge · ${label}` });
  } catch {
    // The tooltip is cosmetic; a failure here must not break the picker.
  }
}

/** Flash the toolbar badge so a failed pick on an internal page is visible. */
async function flashBadge(text: string, title: string): Promise<void> {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
    await chrome.action.setBadgeText({ text });
    await chrome.action.setTitle({ title });
    setTimeout(() => {
      void chrome.action.setBadgeText({ text: '' });
      void syncActionTitle();
    }, 4000);
  } catch {
    // Badge is cosmetic; never let it break the picker path.
  }
}

async function pickOnActiveTab(): Promise<{ ok: boolean; error?: string }> {
  const tabId = await activeTabId();
  if (tabId === null) return { ok: false, error: t('err_no_tab') };
  try {
    await startPicker(tabId);
    return { ok: true };
  } catch (error) {
    await flashBadge('!', t('err_page', [String(error)]));
    return { ok: false, error: String(error) };
  }
}

// Toolbar click used to open the popup. It now goes straight into the picker:
// one less layer between the user and the element they want to flag.
chrome.action.onClicked.addListener(() => {
  // Refresh the tooltip first: the worker may have restarted since the last
  // sync, and a restarted worker falls back to the manifest title.
  void syncActionTitle();
  void pickOnActiveTab();
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'start-picker') return;
  void syncActionTitle();
  void pickOnActiveTab();
});

const EDITOR_MENU_ID = 'nudge.editor';
/** Last value pushed to `contextMenus.update`, so per-keystroke saves stay free. */
let editorMenuEnabled: boolean | null = null;

/**
 * "Resume last annotation" is only honest when there is something to resume.
 * On a fresh install the entry stays visible but disabled, which explains the
 * feature without opening an editor that has no capture behind it.
 */
async function syncEditorMenu(): Promise<void> {
  const stored = (await chrome.storage.local.get(CAPTURE_KEY)) as Record<string, unknown>;
  const enabled = isResumableCapture(stored[CAPTURE_KEY]);
  if (enabled === editorMenuEnabled) return;
  try {
    await chrome.contextMenus.update(EDITOR_MENU_ID, { enabled });
    editorMenuEnabled = enabled;
  } catch {
    // The menu is recreated on the next worker start; it will sync then.
  }
}

function createMenus(): void {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'nudge.pick',
      title: t('menu_pick'),
      contexts: ['all'],
    });
    chrome.contextMenus.create({
      id: EDITOR_MENU_ID,
      title: t('menu_editor'),
      contexts: ['action'],
      enabled: false,
    });
    chrome.contextMenus.create(
      {
        id: 'nudge.settings',
        title: t('menu_settings'),
        contexts: ['action'],
      },
      () => {
        void syncEditorMenu();
      },
    );
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[CAPTURE_KEY]) void syncEditorMenu();
});

const EDITOR_SOURCE_KEY = 'nudge.editorSource';

interface EditorSourceMap {
  [editorTabId: string]: number;
}

async function rememberEditorSource(editorTabId: number | undefined, sourceTabId: number | undefined): Promise<void> {
  if (editorTabId === undefined || sourceTabId === undefined || editorTabId === sourceTabId) return;
  const stored = ((await chrome.storage.session.get(EDITOR_SOURCE_KEY))[EDITOR_SOURCE_KEY] ?? {}) as EditorSourceMap;
  stored[String(editorTabId)] = sourceTabId;
  await chrome.storage.session.set({ [EDITOR_SOURCE_KEY]: stored });
}

async function openEditorTab(sourceTabId: number | undefined): Promise<void> {
  const created = await chrome.tabs.create({
    url: chrome.runtime.getURL('editor.html'),
    ...(sourceTabId === undefined ? {} : { openerTabId: sourceTabId }),
  });
  await rememberEditorSource(created.id, sourceTabId);
}

/**
 * Closing the editor with its ✕ or ⌘W must land back on the page the pick came
 * from. Chrome otherwise activates whatever tab was used last, which is rarely
 * the board the card was drawn on.
 */
chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const stored = ((await chrome.storage.session.get(EDITOR_SOURCE_KEY))[EDITOR_SOURCE_KEY] ?? {}) as EditorSourceMap;
    const source = stored[String(tabId)];
    if (source === undefined) return;
    delete stored[String(tabId)];
    await chrome.storage.session.set({ [EDITOR_SOURCE_KEY]: stored });
    try {
      const tab = await chrome.tabs.get(source);
      await chrome.tabs.update(source, { active: true });
      // The card stays on the page while the editor is open; here we only fold
      // the editor's final state back into it. A failing send must never cost
      // the user the draft, so the tab switch above already happened.
      try {
        await chrome.tabs.sendMessage(source, { type: 'nudge.sync-card' });
      } catch {
        // The page cannot take messages; the card will rebuild on the next pick.
      }
      try {
        await chrome.windows.update(tab.windowId, { focused: true });
      } catch {
        // Focus is cosmetic; the tab is already active.
      }
    } catch {
      // The source tab is gone too; nothing to restore.
    }
  })();
});

/**
 * A fresh install has neither a token nor a base URL, so the first card would
 * fail with an HTTP 401 the user cannot decode. Open the settings page once,
 * on install only — never on an update, where it would interrupt working users.
 */
async function openSetupWhenUnconfigured(): Promise<void> {
  const settings = await loadSettings();
  if (settings.zeusToken) return;
  await chrome.runtime.openOptionsPage();
}

chrome.runtime.onInstalled.addListener((details) => {
  createMenus();
  void syncActionTitle();
  if (details.reason === 'install') void openSetupWhenUnconfigured();
});
chrome.runtime.onStartup.addListener(() => {
  createMenus();
  void syncActionTitle();
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'nudge.pick') {
    void pickOnActiveTab();
    return;
  }
  if (info.menuItemId === EDITOR_MENU_ID) {
    const sourceTab = (info as { tab?: chrome.tabs.Tab }).tab;
    void openEditorTab(sourceTab?.id);
    return;
  }
  if (info.menuItemId === 'nudge.settings') {
    void chrome.runtime.openOptionsPage();
  }
});

interface CreateCardMessage {
  type: 'nudge.create-card';
  payload: CardPayload;
}

interface ListParticipantsMessage {
  type: 'nudge.list-participants';
}

/** The repo allow-list lives on zeus, so every card surface asks the worker. */
interface ListReposMessage {
  type: 'nudge.list-repos';
}

interface StartPickerMessage {
  type: 'nudge.start-picker';
}

/** The content script has no chrome.commands, so it asks the worker. */
interface GetShortcutMessage {
  type: 'nudge.get-shortcut';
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

interface PageContext {
  url: string;
  title: string;
  viewport: { width: number; height: number };
  dpr: number;
  theme: 'light' | 'dark' | 'unknown';
}

interface CaptureMessage {
  type: 'nudge.capture';
  payload: { anchor: Anchor; page: PageContext };
}

/** The in-page card submits text only; the worker owns screenshot + body. */
interface FileCardMessage {
  type: 'nudge.file-card';
  payload: {
    note: string;
    acceptance: string;
    assignee: ParticipantRef | null;
    repo?: string;
    autorun?: boolean;
  };
}

interface OpenEditorMessage {
  type: 'nudge.open-editor';
}

interface OpenBoardMessage {
  type: 'nudge.open-board';
}

interface OpenSettingsMessage {
  type: 'nudge.open-settings';
}

type IncomingMessage =
  | CreateCardMessage
  | ListParticipantsMessage
  | ListReposMessage
  | StartPickerMessage
  | GetShortcutMessage
  | CaptureMessage
  | FileCardMessage
  | OpenEditorMessage
  | OpenBoardMessage
  | OpenSettingsMessage;

/** zeus keeps no human roster, so assignees are agents and org positions. */
interface ParticipantsResult {
  ok: boolean;
  participants?: ParticipantRef[];
  error?: string;
}

interface ReposResult {
  ok: boolean;
  repos?: RepoDescriptor[];
  error?: string;
}

/**
 * Read `GET /api/v1/apollo/repos`. nudge keeps no repo list of its own: the
 * allow-list is zeus's `ZEUS_WORKSPACE_ALLOWED_REPOS`, and a second copy in
 * extension storage drifted from it within a day.
 */
async function listRepos(): Promise<ReposResult> {
  const settings = await loadSettings();
  if (!settings.zeusToken) {
    return { ok: false, error: t('err_no_token') };
  }

  const result = await readRepos(settings.zeusBaseUrl, settings.zeusToken);
  if (result.ok) return { ok: true, repos: result.repos ?? [] };
  if (result.code === 'unreachable') {
    return { ok: false, error: t('err_unreachable', [result.detail ?? '']) };
  }
  return { ok: false, error: t('err_http', [String(result.status ?? ''), (result.detail ?? '').slice(0, 300)]) };
}

async function listParticipants(): Promise<ParticipantsResult> {
  const settings = await loadSettings();
  if (!settings.zeusToken) {
    return { ok: false, error: t('err_no_token') };
  }

  let response: Response;
  try {
    response = await fetch(`${settings.zeusBaseUrl.replace(/\/+$/, '')}/api/v1/board/participants`, {
      headers: { authorization: `Bearer ${settings.zeusToken}` },
      credentials: 'omit',
    });
  } catch (error) {
    return { ok: false, error: t('err_unreachable', [String(error)]) };
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return { ok: false, error: t('err_http', [String(response.status), text.slice(0, 300)]) };
  }

  const data = (await response.json()) as { participants?: unknown };
  const participants = Array.isArray(data.participants) ? (data.participants as ParticipantRef[]) : [];
  return { ok: true, participants };
}

async function createCard(
  payload: CardPayload,
): Promise<{
  ok: boolean;
  id?: string;
  error?: string;
  started?: boolean;
  startError?: string;
  duplicate?: boolean;
}> {
  const settings = await loadSettings();
  if (!settings.zeusToken) {
    return { ok: false, error: t('err_no_token') };
  }

  // A card without a repo cannot be run: the agent has nowhere to work. The
  // gate is here as well as in the UI so a stale page cannot file one.
  if (!(payload.repo ?? '').trim()) {
    return { ok: false, error: t('err_repo_required') };
  }

  // zeus whitelists the fields it keeps; repo and the screenshot path travel
  // inside `description` because body.repo / body.screenshot are dropped.
  const body = buildCreateCardBody(payload);

  let response: Response;
  try {
    response = await fetch(`${settings.zeusBaseUrl.replace(/\/+$/, '')}/api/v1/board/tasks`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${settings.zeusToken}`,
      },
      body: JSON.stringify(body),
      credentials: 'omit',
    });
  } catch (error) {
    return { ok: false, error: t('err_unreachable', [String(error)]) };
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return { ok: false, error: t('err_http', [String(response.status), text.slice(0, 300)]) };
  }

  const created = (await response.json()) as {
    id?: string;
    duplicate?: boolean;
    status?: string;
    execution?: { orgTaskId?: string };
  };
  if (!created.id) return { ok: true };
  const replay = created.duplicate ? { duplicate: true } : {};

  // Picking an element is the intent to have it done; without this the card
  // stops in todo and waits for someone to walk over to the board and press run.
  // Repo already rode along on the create, so the run needs no body.
  if (!shouldAutorun(settings, payload)) return { ok: true, id: created.id, ...replay };
  // A clientRef replay may be retrying an ambiguous failure after the card (and
  // possibly its run) already exists. Only an unstarted todo/backlog card is
  // safe to dispatch; anything else would conflict or start a second run.
  if (created.duplicate && !shouldAutorunDuplicate(created)) {
    return { ok: true, id: created.id, ...replay };
  }

  let started = false;
  let startError: string | undefined;
  try {
    const dispatch = await fetch(
      `${settings.zeusBaseUrl.replace(/\/+$/, '')}/api/v1/board/tasks/${encodeURIComponent(created.id)}/run`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${settings.zeusToken}`,
        },
        body: JSON.stringify({}),
        credentials: 'omit',
      },
    );
    started = dispatch.ok;
    if (!dispatch.ok) {
      const text = await dispatch.text().catch(() => '');
      // Two retries raced past the create: one won the run, the other hit the
      // active-run conflict. The card is running, so this is not an error.
      if (created.duplicate && dispatch.status === 409 && /active run|already/i.test(text)) {
        return { ok: true, id: created.id, ...replay };
      }
      startError = `HTTP ${dispatch.status}: ${text.slice(0, 200)}`;
    }
  } catch (error) {
    startError = String(error);
  }
  // A failed dispatch must not lose the card: it stays filed and runnable.
  return { ok: true, id: created.id, started, ...replay, ...(startError ? { startError } : {}) };
}

/**
 * Write a capture PNG into Downloads/nudge and return its absolute path.
 * zeus has no artifact upload endpoint, so this path inside the card body is
 * the only way the agent (same machine) can open the picture.
 *
 * The data URL goes straight to downloads.download: a service worker cannot
 * mint blob URLs (URL.createObjectURL is unavailable in MV3 workers).
 */
async function persistShot(dataUrl: string | null, capture: Capture): Promise<string | null> {
  if (!dataUrl || !chrome.downloads) return null;
  try {
    const id = await chrome.downloads.download({
      url: dataUrl,
      filename: `nudge/${shotFileName(capture.anchor.selector, capture.capturedAt)}`,
      saveAs: false,
    });
    for (let i = 0; i < 30; i += 1) {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === 'complete' && item.filename) return item.filename;
      if (item?.state === 'interrupted') return null;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    return null;
  } catch {
    return null;
  }
}

/** Build + file a card from the last capture, keeping its screenshot. */
async function fileCardFromLastCapture(input: FileCardMessage['payload']): Promise<{
  ok: boolean;
  id?: string;
  error?: string;
  shotPath?: string | null;
}> {
  let capture = await loadCapture();
  if (!capture) return { ok: false, error: t('err_no_capture') };
  // Captures persisted before clientRef existed get one assigned and saved
  // once, so subsequent in-page/editor retries share the same key.
  if (!capture.clientRef) capture = { ...capture, clientRef: newClientRef() };

  // Keep the typed text on the capture so "在编辑器中微调" opens with it.
  await saveCapture({ ...capture, note: input.note, acceptance: input.acceptance });

  const repo = (input.repo ?? '').trim();
  if (!repo) return { ok: false, error: t('err_repo_required') };
  const shotPath = await persistShot(capture.screenshot, capture);
  const base = buildInlineCard(
    capture,
    input.note,
    input.acceptance,
    input.assignee,
    repo,
    shotPath,
    descriptionLabels(chrome.i18n.getUILanguage()),
  );
  const payload: CardPayload =
    typeof input.autorun === 'boolean' ? { ...base, autorun: input.autorun } : base;
  const result = await createCard(payload);
  return { ...result, shotPath };
}

chrome.runtime.onMessage.addListener((message: IncomingMessage, sender, sendResponse) => {
  if (message?.type === 'nudge.get-shortcut') {
    void (async () => {
      sendResponse({ shortcut: await pickerShortcut() });
    })();
    return true;
  }

  if (message?.type === 'nudge.start-picker') {
    void (async () => {
      sendResponse(await pickOnActiveTab());
    })();
    return true;
  }

  if (message?.type === 'nudge.capture') {
    void (async () => {
      try {
        // A failed screenshot must not lose the capture: the anchor is still
        // worth filing, and the card shows the missing-image warning.
        let screenshot: string | null = null;
        let warning = '';
        try {
          const tab = await activeTab();
          if (tab && typeof tab.windowId === 'number') {
            screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
          }
        } catch (error) {
          const raw = String(error);
          // The permission sentence is unreadable as-is; say what to do instead.
          warning = t(isActiveTabDenied(raw) ? 'err_shot_active_tab' : 'err_shot', [raw]);
        }
        const capture: Capture = {
          anchor: message.payload.anchor,
          page: message.payload.page,
          note: '',
          acceptance: '',
          screenshot,
          annotations: [],
          capturedAt: new Date().toISOString(),
          clientRef: newClientRef(),
        };
        await saveCapture(capture);
        // The page card renders the thumbnail right away; the editor reads the
        // same capture back from storage.
        sendResponse({ ok: true, capture, warning });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.file-card') {
    void (async () => {
      try {
        sendResponse(await fileCardFromLastCapture(message.payload));
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.list-participants') {
    void (async () => {
      try {
        sendResponse(await listParticipants());
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.list-repos') {
    void (async () => {
      try {
        sendResponse(await listRepos());
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.create-card') {
    void (async () => {
      try {
        sendResponse(await createCard(message.payload));
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.open-editor') {
    void (async () => {
      try {
        await openEditorTab(sender.tab?.id);
        sendResponse({ ok: true });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.open-board') {
    void (async () => {
      try {
        const settings = await loadSettings();
        await chrome.tabs.create({ url: boardUrl(settings.zeusBaseUrl) });
        sendResponse({ ok: true });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.open-settings') {
    void (async () => {
      try {
        await chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  return false;
});

export {};
