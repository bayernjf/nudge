/**
 * nudge service worker.
 *
 * Two jobs only:
 *   1. inject the picker into the active tab (command or popup button);
 *   2. turn the last capture into a zeus board card.
 *
 * Everything else — the board, the assignee roster, the acceptance flow — lives
 * in zeus. nudge is a filing front-end, not a tracker.
 */

interface ParticipantRef {
  type: 'human' | 'agent' | 'role' | 'team';
  id: string;
  name: string;
}

interface Settings {
  zeusBaseUrl: string;
  zeusToken: string;
  defaultRepo: string;
}

const SETTINGS_KEY = 'nudge.settings';

const DEFAULTS: Settings = {
  zeusBaseUrl: 'http://127.0.0.1:8787',
  zeusToken: '',
  defaultRepo: '',
};

async function readSettings(): Promise<Settings> {
  const stored = (await chrome.storage.local.get(SETTINGS_KEY)) as Record<string, Partial<Settings> | undefined>;
  return { ...DEFAULTS, ...(stored[SETTINGS_KEY] ?? {}) };
}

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

async function activeTabId(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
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
  payload: {
    title: string;
    description: string;
    acceptance: string;
    assignee: ParticipantRef | null;
    repo: string;
  };
}

interface StartPickerMessage {
  type: 'nudge.start-picker';
}

type IncomingMessage = CreateCardMessage | StartPickerMessage;

/** Compose a card body zeus will accept, keeping the anchor readable in Markdown. */
function composeDescription(payload: CreateCardMessage['payload']): string {
  return payload.description;
}

async function createCard(payload: CreateCardMessage['payload']): Promise<{ ok: boolean; id?: string; error?: string }> {
  const settings = await readSettings();
  if (!settings.zeusToken) {
    return { ok: false, error: '未配置 zeus token，请先在扩展设置里填写' };
  }

  const body: Record<string, unknown> = {
    title: payload.title,
    description: composeDescription(payload),
    status: 'backlog',
  };
  if (payload.acceptance) body.acceptance = payload.acceptance;
  if (payload.assignee) body.assignee = payload.assignee;
  if (payload.repo) body.description = `${payload.description}\n\nrepo: \`${payload.repo}\``;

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
