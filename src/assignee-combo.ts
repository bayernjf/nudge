/**
 * Assignee combobox shared by the in-page card and the editor side panel.
 *
 * Both hosts used to carry their own copy: the structure, the keyboard model
 * and the placement drifted apart while the behaviours stayed identical. The
 * widget now builds its own DOM here, so a host only supplies texts and a label
 * function. Colours come from the --combo-* tokens in assignee-combo.css, which
 * the build inlines into both stylesheets.
 */

export interface ComboParticipant {
  type: string;
  id: string;
  name: string;
}

export interface ComboTexts {
  /** Placeholder inside the search field. */
  search: string;
  /** The roster loaded, but nothing matched the term. */
  noMatch: string;
  /** The roster came back empty. */
  empty: string;
  /** Row that clears the current choice. */
  clear: string;
  /** Trigger label while nothing is picked; defaults to `clear`. */
  placeholder?: string;
  /** Shown next to the trigger while the roster request is in flight. */
  loading: string;
  /** Shown next to the trigger once the roster arrives. */
  count: (total: number) => string;
  /** Shown next to the trigger when the roster is empty. */
  none: string;
}

export interface AssigneeComboOptions<T extends ComboParticipant = ComboParticipant> {
  texts: ComboTexts;
  /** Small line under the trigger; the hosts place it in their own layout. */
  hint?: HTMLElement | null;
  ariaLabel?: string;
  /** Defaults to `name（type）`, the wording both hosts already used. */
  label?: (participant: T) => string;
  onChange?: (participant: T | null) => void;
}

export interface AssigneeCombo<T extends ComboParticipant = ComboParticipant> {
  readonly root: HTMLElement;
  readonly button: HTMLButtonElement;
  isOpen(): boolean;
  close(): void;
  /** Detaches the global listeners; call it when the host is removed. */
  destroy(): void;
  setParticipants(list: T[]): void;
  /** Loading/error state surfaced inside the menu, not only in the host hint. */
  setStatus(status: 'loading' | 'ready' | 'error', message?: string): void;
  setHint(text: string): void;
  selected(): T | null;
  select(participant: T | null, options?: { focus?: boolean }): void;
}

let sequence = 0;

export function mountAssigneeCombo<T extends ComboParticipant = ComboParticipant>(
  host: HTMLElement,
  options: AssigneeComboOptions<T>,
): AssigneeCombo<T> {
  const { texts, hint } = options;
  /** "Nothing picked" is a state, not the clear command; hosts may separate them. */
  const emptyLabel = texts.placeholder ?? texts.clear;
  const label = options.label ?? ((participant: T) => `${participant.name}（${participant.type}）`);
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  const listId = `nudge-assignee-${(sequence += 1)}`;

  host.classList.add('assignee');
  host.textContent = '';

  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'assignee-btn';
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', listId);

  const value = doc.createElement('span');
  value.className = 'assignee-value';
  value.textContent = emptyLabel;

  const caret = doc.createElement('span');
  caret.className = 'assignee-caret';
  caret.setAttribute('aria-hidden', 'true');
  caret.textContent = '▾';

  button.append(value, caret);

  const menu = doc.createElement('div');
  menu.className = 'assignee-menu';
  menu.hidden = true;

  const search = doc.createElement('input');
  search.type = 'text';
  search.className = 'assignee-search';
  search.placeholder = texts.search;
  search.autocomplete = 'off';
  search.spellcheck = false;

  const list = doc.createElement('div');
  list.className = 'assignee-list';
  list.id = listId;
  list.setAttribute('role', 'listbox');
  if (options.ariaLabel) list.setAttribute('aria-label', options.ariaLabel);

  menu.append(search, list);
  host.append(button, menu);

  let participants: T[] = [];
  let visible: T[] = [];
  let picked: T | null = null;
  let status: 'loading' | 'ready' | 'error' = 'loading';
  let statusMessage = '';
  /** Row index inside the rendered list, counting the clear row when shown. */
  let activeRow = 0;

  function setHint(text: string): void {
    if (hint) hint.textContent = text;
  }

  function render(): void {
    const term = search.value.trim().toLowerCase();
    visible = term
      ? participants.filter((participant) =>
          `${participant.name} ${participant.type}`.toLowerCase().includes(term),
        )
      : participants.slice();
    const offset = term ? 0 : 1;
    activeRow = Math.max(0, Math.min(activeRow, visible.length + offset - 1));
    list.textContent = '';

    if (offset) {
      const row = doc.createElement('button');
      row.type = 'button';
      row.className = 'assignee-option' + (activeRow === 0 ? ' active' : '');
      row.dataset.clear = '1';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(picked === null));
      const mark = doc.createElement('span');
      mark.className = 'assignee-mark';
      mark.textContent = '✓';
      const name = doc.createElement('span');
      name.className = 'assignee-name';
      name.textContent = texts.clear;
      row.append(mark, name);
      list.append(row);
    }

    if (status === 'loading' || status === 'error') {
      const box = doc.createElement('div');
      box.className = 'assignee-empty';
      box.dataset.state = status;
      box.setAttribute('role', status === 'error' ? 'alert' : 'status');
      box.textContent =
        status === 'loading' ? texts.loading : statusMessage || texts.empty;
      list.append(box);
      return;
    }

    if (!visible.length) {
      const empty = doc.createElement('div');
      empty.className = 'assignee-empty';
      empty.textContent = term && participants.length ? texts.noMatch : texts.empty;
      list.append(empty);
      return;
    }

    visible.forEach((participant, index) => {
      const row = doc.createElement('button');
      row.type = 'button';
      row.className = 'assignee-option' + (index + offset === activeRow ? ' active' : '');
      row.dataset.index = String(index);
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(participant === picked));
      const mark = doc.createElement('span');
      mark.className = 'assignee-mark';
      mark.textContent = '✓';
      const name = doc.createElement('span');
      name.className = 'assignee-name';
      name.textContent = label(participant);
      row.append(mark, name);
      list.append(row);
    });
  }

  /** The menu is fixed: both hosts scroll containers that would clip it. */
  function position(): void {
    const rect = button.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 200), win.innerWidth - 16);
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(8, Math.min(rect.left, win.innerWidth - width - 8))}px`;
    const below = win.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    menu.style.maxHeight = `${Math.max(140, Math.min(252, Math.max(below, above)))}px`;
    if (below >= 150 || below >= above) {
      menu.style.top = `${rect.bottom + 6}px`;
      menu.style.bottom = '';
    } else {
      menu.style.top = '';
      menu.style.bottom = `${win.innerHeight - rect.top + 6}px`;
    }
  }

  function scrollActiveIntoView(): void {
    const row = list.querySelector('.assignee-option.active') as HTMLElement | null;
    row?.scrollIntoView({ block: 'nearest' });
  }

  function open(): void {
    search.value = '';
    activeRow = picked ? Math.max(0, 1 + participants.indexOf(picked)) : 0;
    render();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    position();
    search.focus();
    search.select();
    scrollActiveIntoView();
  }

  function close(): void {
    if (menu.hidden) return;
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }

  function select(participant: T | null, selectOptions?: { focus?: boolean }): void {
    picked = participant;
    value.textContent = participant ? label(participant) : emptyLabel;
    close();
    if (selectOptions?.focus !== false) button.focus();
    options.onChange?.(participant);
  }

  function setParticipants(next: T[]): void {
    participants = next;
    status = 'ready';
    statusMessage = '';
    // A restored pick arrives as a plain object, so an identity check would
    // drop it; rebind to the roster entry with the same id and type instead.
    const held = picked;
    if (held) {
      picked = next.find((item) => item.id === held.id && item.type === held.type) ?? null;
      value.textContent = picked ? label(picked) : emptyLabel;
    }
    setHint(next.length ? texts.count(next.length) : texts.none);
    if (!menu.hidden) render();
  }

  function setStatus(next: 'loading' | 'ready' | 'error', message = ''): void {
    status = next;
    statusMessage = message;
    if (!menu.hidden) render();
  }

  button.addEventListener('click', () => {
    if (menu.hidden) open();
    else close();
  });

  search.addEventListener('input', () => {
    activeRow = 0;
    render();
    scrollActiveIntoView();
  });

  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      button.focus();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const rowCount = visible.length + (search.value.trim() ? 0 : 1);
      if (!rowCount) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      activeRow = (activeRow + step + rowCount) % rowCount;
      render();
      scrollActiveIntoView();
      return;
    }
    if (event.key === 'Enter') {
      const offset = search.value.trim() ? 0 : 1;
      if (offset && activeRow === 0) {
        event.preventDefault();
        select(null);
        return;
      }
      const participant = visible[activeRow - offset];
      if (!participant) return;
      event.preventDefault();
      select(participant);
    }
  });

  list.addEventListener('click', (event) => {
    const row = (event.target as Element | null)?.closest('.assignee-option') as HTMLElement | null;
    if (!row) return;
    if (row.dataset.clear) {
      select(null);
      return;
    }
    const participant = visible[Number(row.dataset.index)];
    if (participant) select(participant);
  });

  // Click elsewhere, scroll a host container or resize: the menu is fixed and
  // would otherwise float away from its trigger.
  const onPointerDown = (event: Event): void => {
    if (menu.hidden) return;
    // The card lives in a shadow root, so a document listener sees the host
    // element as the target instead of the row. composedPath keeps the real
    // path, otherwise the menu closed on its own pointerdown and the following
    // click never reached the row.
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.includes(host)) return;
    const target = event.target as Node | null;
    if (target && host.contains(target)) return;
    close();
  };
  const onScroll = (event: Event): void => {
    if (menu.hidden) return;
    const target = event.target as Node | null;
    if (target && host.contains(target)) return;
    close();
  };
  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('scroll', onScroll, true);
  win.addEventListener('resize', close);

  function destroy(): void {
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('scroll', onScroll, true);
    win.removeEventListener('resize', close);
  }

  if (texts.loading) setHint(texts.loading);

  return {
    root: host,
    button,
    isOpen: () => !menu.hidden,
    close,
    destroy,
    setParticipants,
    setStatus,
    setHint,
    selected: () => picked,
    select,
  };
}
