/**
 * nudge service worker.
 *
 * Three jobs only:
 *   1. inject the picker into the active tab (command or popup button);
 *   2. list the assignable participants for the editor dropdown;
 *   3. turn the last capture into a zeus board card.
 *
 * Everything else — the board, the assignee roster, the acceptance flow — lives
 * in zeus. nudge is a filing front-end, not a tracker.
 */

import {
  buildCreateCardBody,
  loadSettings,
  type CardPayload,
  type ParticipantRef,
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

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'start-picker') return;
  void (async () => {
    const tabId = await activeTabId();
    if (tabId === null) return;
    await startPicker(tabId);
  })();
});

interface CreateCardMessage {
  type: 'nudge.create-card';
  payload: CardPayload;
}

interface ListParticipantsMessage {
  type: 'nudge.list-participants';
}

interface StartPickerMessage {
  type: 'nudge.start-picker';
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

type IncomingMessage = CreateCardMessage | ListParticipantsMessage | StartPickerMessage | CaptureMessage;

/** zeus keeps no human roster, so assignees are agents and org positions. */
interface ParticipantsResult {
  ok: boolean;
  participants?: ParticipantRef[];
  error?: string;
}

async function listParticipants(): Promise<ParticipantsResult> {
  const settings = await loadSettings();
  if (!settings.zeusToken) {
    return { ok: false, error: '未配置 zeus token，请先在扩展设置里填写' };
  }

  let response: Response;
  try {
    response = await fetch(`${settings.zeusBaseUrl.replace(/\/+$/, '')}/api/v1/board/participants`, {
      headers: { authorization: `Bearer ${settings.zeusToken}` },
    });
  } catch (error) {
    return { ok: false, error: `连不上 zeus：${String(error)}` };
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return { ok: false, error: `zeus 返回 ${response.status}：${text.slice(0, 300)}` };
  }

  const data = (await response.json()) as { participants?: unknown };
  const participants = Array.isArray(data.participants) ? (data.participants as ParticipantRef[]) : [];
  return { ok: true, participants };
}

async function createCard(payload: CardPayload): Promise<{ ok: boolean; id?: string; error?: string }> {
  const settings = await loadSettings();
  if (!settings.zeusToken) {
    return { ok: false, error: '未配置 zeus token，请先在扩展设置里填写' };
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
    });
  } catch (error) {
    return { ok: false, error: `连不上 zeus：${String(error)}` };
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return { ok: false, error: `zeus 返回 ${response.status}：${text.slice(0, 300)}` };
  }

  const created = (await response.json()) as { id?: string };
  return { ok: true, ...(created.id ? { id: created.id } : {}) };
}

chrome.runtime.onMessage.addListener((message: IncomingMessage, _sender, sendResponse) => {
  if (message?.type === 'nudge.start-picker') {
    void (async () => {
      const tabId = await activeTabId();
      if (tabId === null) {
        sendResponse({ ok: false, error: '没有活动标签页' });
        return;
      }
      try {
        await startPicker(tabId);
        sendResponse({ ok: true });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }

  if (message?.type === 'nudge.capture') {
    void (async () => {
      try {
        let screenshot: string | null = null;
        const tab = await activeTab();
        if (tab && typeof tab.windowId === 'number') {
          screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        }
        const capture = {
          anchor: message.payload.anchor,
          page: message.payload.page,
          note: '',
          acceptance: '',
          screenshot,
          annotations: [] as import('./annotate').Annotation[],
          capturedAt: new Date().toISOString(),
        };
        await chrome.storage.local.set({ 'nudge.lastCapture': capture });
        sendResponse({ ok: true });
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

  return false;
});

export {};
