/** Popup: show the last capture, collect the note, file the card. */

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
  screenshot: string | null;
  capturedAt: string;
}

interface Settings {
  zeusBaseUrl: string;
  zeusToken: string;
  defaultRepo: string;
}

const SETTINGS_KEY = 'nudge.settings';
const CAPTURE_KEY = 'nudge.lastCapture';
const DEFAULTS: Settings = { zeusBaseUrl: 'http://127.0.0.1:8787', zeusToken: '', defaultRepo: '' };

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const nodes = {
  capture: el<HTMLElement>('capture'),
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
  zeusBaseUrl: el<HTMLInputElement>('zeusBaseUrl'),
  zeusToken: el<HTMLInputElement>('zeusToken'),
  defaultRepo: el<HTMLInputElement>('defaultRepo'),
  saveSettings: el<HTMLButtonElement>('saveSettings'),
};

let current: Capture | null = null;
let settings: Settings = { ...DEFAULTS };

function setStatus(text: string, kind: 'ok' | 'err' | '' = ''): void {
  nodes.status.textContent = text;
  nodes.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function render(capture: Capture | null): void {
  current = capture;
  if (!capture) {
    nodes.capture.hidden = true;
    nodes.empty.hidden = false;
    nodes.file.disabled = true;
    return;
  }

  nodes.capture.hidden = false;
  nodes.empty.hidden = true;
  nodes.selector.textContent = capture.anchor.selector;
  nodes.page.textContent = `${capture.page.url} · ${capture.page.viewport.width}×${capture.page.viewport.height} @${capture.page.dpr}x`;

  const component = capture.anchor.component;
  const stack = component?.stack ?? [];
  nodes.componentRow.hidden = stack.length === 0;
  nodes.component.textContent = stack.slice(0, 4).join(' ← ');

  const source = component?.source;
  nodes.sourceRow.hidden = !source;
  nodes.source.textContent = source ? `${source.fileName}:${source.lineNumber}` : '';

  nodes.note.value = capture.note;
  nodes.file.disabled = false;
}

async function load(): Promise<void> {
  const stored = (await chrome.storage.local.get([SETTINGS_KEY, CAPTURE_KEY])) as Record<string, unknown>;
  settings = { ...DEFAULTS, ...((stored[SETTINGS_KEY] as Partial<Settings> | undefined) ?? {}) };
  nodes.zeusBaseUrl.value = settings.zeusBaseUrl;
  nodes.zeusToken.value = settings.zeusToken;
  nodes.defaultRepo.value = settings.defaultRepo;
  render((stored[CAPTURE_KEY] as Capture | undefined) ?? null);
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

nodes.pick.addEventListener('click', () => {
  setStatus('已进入选取模式，去页面上点一个元素');
  void chrome.runtime.sendMessage({ type: 'nudge.start-picker' });
});

nodes.file.addEventListener('click', () => {
  if (!current) return;
  const repo = settings.defaultRepo.trim();
  const payload = {
    title: titleFor(current),
    description: buildDescription(current, repo),
    acceptance: nodes.acceptance.value.trim(),
    assignee: null as ParticipantRef | null,
    repo,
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
  render((changes[CAPTURE_KEY]?.newValue as Capture | undefined) ?? null);
});

void load();

export {};
