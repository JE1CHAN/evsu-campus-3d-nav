/**
 * The search bar over the map: one box for buildings, rooms, offices, staff, services and events.
 *
 * Typing -> GET /api/search?q=... (same matching as AGILA, but no AI) + the loaded events -> rows.
 * Database text is only ever inserted with textContent, never as HTML.
 */
import { icon } from './icons.js';

const TYPES = {
  building: ['Building', 'building-2'],
  room: ['Room', 'door-open'],
  directory_office: ['Office', 'concierge-bell'],
  office: ['Office', 'concierge-bell'],
  staff: ['Staff', 'users'],
  faculty: ['Faculty', 'users'],
  service: ['Service', 'clipboard-list'],
  guide: ['Step-by-step guide', 'clipboard-list'],
  event: ['Event', 'calendar-days'],
  announcement: ['Announcement', 'calendar-days'],
};
const MIN_LENGTH = 2;            // same minimum as the API
const TYPING_PAUSE_MS = 200;

export function createCampusSearch({
  form, input, clearButton, results, status, list, askButton,
  apiBase, findEvents, onOpen, onPick, onAskAgila,
}) {
  let timer = null;
  let request = null;
  let items = [];                // what the list shows; empty while a new search is running

  const query = () => input.value.trim();

  function setOpen(open) {
    if (open && results.hidden) onOpen?.();
    results.hidden = !open;
  }

  function row(item) {
    const [label, iconName] = TYPES[item.type];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'row';
    button.disabled = !item.object_name && !item.slug && !item.event;   // nowhere to go: text only
    button.innerHTML = icon(iconName);                    // static string from icons.js
    const copy = document.createElement('span');
    const title = document.createElement('span');
    title.textContent = item.title;
    const detail = document.createElement('span');
    detail.className = 'search__detail';
    detail.textContent = [label, item.detail].filter(Boolean).join(' · ');
    copy.append(title, detail);
    button.append(copy);
    button.addEventListener('click', () => pick(item));
    const li = document.createElement('li');
    li.append(button);
    return li;
  }

  function render(message, { ask = false } = {}) {
    status.textContent = message;
    askButton.hidden = !ask;
    list.replaceChildren(...items.map(row));
    results.scrollTop = 0;
  }

  async function run() {
    const q = query();
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    try {
      const response = await fetch(`${apiBase}/search?q=${encodeURIComponent(q)}`, { signal });
      if (!response.ok) throw new Error(`API error ${response.status}`);
      const data = await response.json();
      if (signal.aborted) return;
      items = [...data.results, ...findEvents(q)];
      const count = `${items.length} ${items.length === 1 ? 'result' : 'results'}`;
      render(items.length ? count : `Nothing found for “${q}”.`, { ask: !items.length });
    } catch (error) {
      if (signal.aborted) return;
      console.error('Search failed:', error);
      items = [];
      render('Search isn’t working right now. Try again, or pick a place from the menu.');
    }
  }

  function changed() {
    clearTimeout(timer);
    request?.abort();
    items = [];
    clearButton.hidden = !input.value;
    if (query().length < MIN_LENGTH) { setOpen(false); return; }
    status.textContent = 'Searching…';     // the old rows stay until the new ones arrive
    askButton.hidden = true;
    setOpen(true);
    timer = setTimeout(run, TYPING_PAUSE_MS);
  }

  function pick(item) {
    setOpen(false);
    input.blur();                          // puts the on-screen keyboard away
    onPick(item);
  }

  function clear() {
    input.value = '';
    changed();
  }

  input.addEventListener('input', changed);
  input.addEventListener('focus', () => { if (query().length >= MIN_LENGTH) setOpen(true); });
  clearButton.addEventListener('click', () => { clear(); input.focus(); });
  askButton.addEventListener('click', () => { setOpen(false); onAskAgila(query()); });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (items.length) list.querySelector('.row:not(:disabled)')?.click();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!form.contains(event.target)) setOpen(false);
  });

  return {
    focus: () => input.focus(),
    isOpen: () => !results.hidden,
    close: () => setOpen(false),
    clear,
  };
}
