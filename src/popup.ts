/**
 * Options page: connection settings, the last capture, and the editor entry.
 *
 * The toolbar no longer opens this page — it starts the picker directly. This
 * lives at `options_ui` (and stays reachable from the toolbar context menu).
 * Annotation still belongs to editor.html: a narrow popup cannot aim at a 40px
 * button inside a 2716px-wide screenshot.
 */

import {
  CAPTURE_KEY,
  DEFAULTS,
  loadCapture,
  loadSettings,
  saveSettings,
  type Capture,
  type Settings,
} from './capture.js';

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

const nodes = {
  capture: el<HTMLElement>('capture'),
  shotRow: el<HTMLElement>('shotRow'),
  thumb: el<HTMLImageElement>('thumb'),
  shotMeta: el<HTMLElement>('shotMeta'),
  openEditor: el<HTMLButtonElement>('openEditor'),
  empty: el<HTMLElement>('empty'),
  selector: el<HTMLElement>('selector'),
  componentRow: el<HTMLElement>('componentRow'),
  component: el<HTMLElement>('component'),
  sourceRow: el<HTMLElement>('sourceRow'),
  source: el<HTMLElement>('source'),
  page: el<HTMLElement>('page'),
  status: el<HTMLElement>('status'),
  zeusBaseUrl: el<HTMLInputElement>('zeusBaseUrl'),
  zeusToken: el<HTMLInputElement>('zeusToken'),
  defaultRepo: el<HTMLInputElement>('defaultRepo'),
  autoOpenBoard: el<HTMLInputElement>('autoOpenBoard'),
  autoOpenEditor: el<HTMLInputElement>('autoOpenEditor'),
  saveSettings: el<HTMLButtonElement>('saveSettings'),
};

function setStatus(text: string, kind: 'ok' | 'err' | '' = ''): void {
  nodes.status.textContent = text;
  nodes.status.className = `status${kind ? ` ${kind}` : ''}`;
}

function render(capture: Capture | null): void {
  if (!capture) {
    nodes.capture.hidden = true;
    nodes.shotRow.hidden = true;
    nodes.empty.hidden = false;
    nodes.openEditor.disabled = true;
    return;
  }

  nodes.capture.hidden = false;
  nodes.empty.hidden = true;
  nodes.openEditor.disabled = false;

  if (capture.screenshot) {
    nodes.shotRow.hidden = false;
    nodes.thumb.src = capture.screenshot;
    const count = capture.annotations.length;
    nodes.shotMeta.textContent = count > 0 ? `已标注 ${count} 处 · 点上面按钮继续编辑` : '还没有标注';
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
}

async function load(): Promise<void> {
  const settings = await loadSettings();
  nodes.zeusBaseUrl.value = settings.zeusBaseUrl;
  nodes.zeusToken.value = settings.zeusToken;
  nodes.defaultRepo.value = settings.defaultRepo;
  nodes.autoOpenBoard.checked = settings.autoOpenBoard;
  nodes.autoOpenEditor.checked = settings.autoOpenEditor;
  render(await loadCapture());
}

nodes.openEditor.addEventListener('click', () => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('editor.html') });
});

nodes.saveSettings.addEventListener('click', () => {
  const next: Settings = {
    zeusBaseUrl: nodes.zeusBaseUrl.value.trim() || DEFAULTS.zeusBaseUrl,
    zeusToken: nodes.zeusToken.value.trim(),
    defaultRepo: nodes.defaultRepo.value.trim(),
    autoOpenBoard: nodes.autoOpenBoard.checked,
    autoOpenEditor: nodes.autoOpenEditor.checked,
  };
  void saveSettings(next).then(() => setStatus('设置已保存', 'ok'));
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(CAPTURE_KEY in changes)) return;
  void loadCapture().then(render);
});

void load();

export {};
