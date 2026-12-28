/**
 * Admin page. Talks only to /api/admin/* (cookie login, same origin).
 * Overview: what the kiosk shows now, built from the same endpoints as the other tabs.
 * Staff can: add / edit / hide / delete events; add / edit / delete rooms and MOVE a room or office
 * to another building; rename a building and edit its description; add / edit / delete services;
 * edit office hours and locations; edit the clearance guide.
 * Rooms, buildings, accounts and the change log are for the main admin only. The server enforces
 * this; here the buttons are only left out.
 * All text from the server goes in with textContent, never as HTML.
 */
import { icon, hydrateIcons } from '../js/icons.js';
import { isOfficeOpenNow } from '../js/services-directory.js';

const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;
const cssMs = (name, fallback) => parseFloat(getComputedStyle(root).getPropertyValue(name)) || fallback;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Follow the computer's light / dark setting until someone picks a theme on this computer.
const THEME_KEY = 'evsu-admin-theme';
const dark = matchMedia('(prefers-color-scheme: dark)');
const themeButtons = document.querySelectorAll('[data-theme-choice]');
function setTheme(theme) {
  root.dataset.theme = theme;
  themeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === theme)));
}
function syncTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch { /* storage blocked: follow the computer */ }
  setTheme(saved === 'dark' || saved === 'light' ? saved : dark.matches ? 'dark' : 'light');
}
themeButtons.forEach((b) => b.addEventListener('click', () => {
  setTheme(b.dataset.themeChoice);
  try { localStorage.setItem(THEME_KEY, b.dataset.themeChoice); } catch { /* applies until reload */ }
}));
syncTheme(); dark.addEventListener('change', syncTheme);
hydrateIcons();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function mascot(name, size) {
  const assets = {
    admin_login: 'agila_admin_login.png',
    admin_empty: 'agila_admin_empty.png',
    admin_error: 'agila_admin_error.png',
    admin_off: 'agila_admin_off.png',
  };
  const img = el('img', `mascot mascot--${size}`);
  img.src = `../assets/${assets[name]}`;
  img.width = 144;
  img.height = 144;
  img.decoding = 'async';
  img.alt = '';
  if (size !== 'login') img.loading = 'lazy';
  img.onerror = () => { img.hidden = true; };
  return img;
}
function withIcon(name, label, className = 'btn', size = 20) {
  const b = el('button', className);
  b.type = 'button';
  const span = el('span'); span.style.display = 'contents'; span.innerHTML = icon(name, { size });
  b.append(span, document.createTextNode(label));
  return b;
}

function iconTile(name) {
  const tile = el('span', 'tile-icon'); tile.innerHTML = icon(name, { size: 20 });
  return tile;
}
function editButton(name, onClick) {
  const b = withIcon('pencil', 'Edit', 'btn btn--small', 16);
  b.setAttribute('aria-label', `Edit ${name}`); b.addEventListener('click', onClick);
  return b;
}
function deleteButton(name, onClick) {
  const b = el('button', 'btn btn--small btn--delete'); b.type = 'button'; b.innerHTML = icon('trash-2', { size: 18 });
  b.title = 'Delete'; b.setAttribute('aria-label', `Delete ${name}`); b.addEventListener('click', onClick);
  return b;
}

// --- API ------------------------------------------------------------------------------------
class ApiError extends Error {
  constructor(status, message, field) { super(message); this.status = status; this.field = field; }
}
async function api(method, path, body) {
  let response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check the connection and try again.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && path !== '/login') { showExpired(); throw new ApiError(401, 'Please sign in again.'); }
  const d = data.detail;
  if (Array.isArray(d)) {                       // FastAPI validation error
    const first = d[0] ?? {};
    throw new ApiError(422, String(first.msg ?? 'Check the form.').replace(/^Value error, /, ''), first.loc?.at(-1) ?? null);
  }
  if (d && typeof d === 'object') throw new ApiError(response.status, d.message, d.field);
  throw new ApiError(response.status, typeof d === 'string' ? d : 'Something went wrong. Try again.');
}

// --- toast (transitions.dev: toast) ----------------------------------------------------------
const toastEl = $('#toast');
let toastTimer = null;
function toast(message, kind = 'ok') {
  clearTimeout(toastTimer);
  toastEl.classList.remove('is-open');
  void toastEl.offsetWidth;
  toastEl.dataset.kind = kind;
  toastEl.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  toastEl.replaceChildren();
  const i = el('span'); i.style.display = 'contents';
  i.innerHTML = icon(kind === 'error' ? 'triangle-alert' : 'circle-check', { size: 24 });
  toastEl.append(i, el('span', undefined, message));
  requestAnimationFrame(() => toastEl.classList.add('is-open'));
  toastTimer = setTimeout(() => toastEl.classList.remove('is-open'), kind === 'error' ? 6000 : 3500);
}

function setFeedback(element, message, kind) {
  element.textContent = message;
  element.dataset.kind = kind;
  element.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  element.setAttribute('aria-live', kind === 'error' ? 'assertive' : 'polite');
  element.hidden = false;
}
function clearFeedback(element) {
  element.textContent = '';
  element.hidden = true;
}

// --- field error shake (transitions.dev: error state shake) ----------------------------------
function showFieldError(wrap, message) {
  const box = wrap.querySelector('.t-input');
  const msg = wrap.querySelector('.t-error-msg');
  msg.textContent = message;
  wrap.classList.add('is-error'); box.classList.add('is-error');
  box.classList.remove('is-shaking'); void box.offsetWidth; box.classList.add('is-shaking');
  const shakeMs = cssMs('--shake-dur-a', 80) * 2 + cssMs('--shake-dur-b', 60) * 2;
  setTimeout(() => box.classList.remove('is-shaking'), shakeMs + 20);
  clearTimeout(wrap._revert);
  wrap._revert = setTimeout(() => clearFieldError(wrap), shakeMs + cssMs('--revert-hold', 3000) + 3000); // stays long enough to read
  wrap.querySelector('input, select, textarea')?.focus({ preventScroll: false });
}
function clearFieldError(wrap) {
  clearTimeout(wrap._revert);
  wrap.classList.remove('is-error'); wrap.querySelector('.t-input')?.classList.remove('is-error');
}

// --- dialog (transitions.dev: modal) ---------------------------------------------------------
const dialog = $('#dialog');
const dialogForm = $('#dialog-form');
let dialogDone = null;                         // resolves the open dialog's promise
let dialogSubmit = null;
let dialogParked = false;                      // a form waiting for the user to sign in again

function openDialog() {
  dialog.classList.remove('is-closing');
  dialog.showModal();
  requestAnimationFrame(() => dialog.classList.add('is-open'));
}
function closeDialog(result = null) {
  if (!dialog.open) return;
  dialog.classList.remove('is-open'); dialog.classList.add('is-closing');
  const finish = () => { dialog.classList.remove('is-closing'); dialog.close(); dialogDone?.(result); dialogDone = null; dialogSubmit = null; };
  if (reduced()) finish(); else setTimeout(finish, cssMs('--modal-close-dur', 150));
}
dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeDialog(null); });   // Esc
$('#dialog-cancel').addEventListener('click', () => closeDialog(null));

/** Build a field. def: {name,label,type,options,hint,readonly,value,required} */
function buildField(def) {
  if (def.type === 'checkbox') {
    const label = el('label', 'check');
    const input = el('input'); input.type = 'checkbox'; input.name = def.name; input.checked = !!def.value;
    label.append(input, document.createTextNode(def.label));
    const wrap = el('div', 'field'); wrap.append(label);
    return { wrap, input, get: () => input.checked };
  }
  if (def.type === 'checkgroup') {
    const wrap = el('fieldset', 't-input-wrap field');
    const box = el('div', 't-input control check-group');
    for (const o of def.options) {
      const label = el('label', 'check');
      const input = el('input'); input.type = 'checkbox'; input.value = String(o.value);
      input.checked = def.value.includes(o.value);
      label.append(input, document.createTextNode(o.label)); box.append(label);
    }
    const err = el('p', 't-error-msg field__error'); err.setAttribute('role', 'alert');
    wrap.append(el('legend', undefined, def.label), box, err);
    wrap.addEventListener('change', () => clearFieldError(wrap));
    return { wrap, get: () => [...box.querySelectorAll(':checked')].map((i) => Number(i.value)) };
  }
  const wrap = el('div', 't-input-wrap field');
  const id = `f-${def.name}`;
  const label = el('label', undefined, def.label); label.htmlFor = id;
  const box = el('div', 't-input control');
  let input;
  if (def.type === 'select') {
    input = el('select');
    for (const o of def.options) { const op = el('option', undefined, o.label); op.value = String(o.value); input.append(op); }
    input.value = def.value == null ? '' : String(def.value);
  } else if (def.type === 'textarea') {
    input = el('textarea'); input.value = def.value ?? '';
  } else {
    input = el('input'); input.type = def.type ?? 'text'; input.value = def.value ?? '';
    if (def.readonly) { input.readOnly = true; box.dataset.readonly = ''; }
  }
  input.id = id; input.name = def.name;
  if (def.maxlength) input.maxLength = def.maxlength;
  if (def.autocomplete !== undefined) input.autocomplete = def.autocomplete;
  box.append(input);
  const err = el('p', 't-error-msg field__error'); err.setAttribute('role', 'alert');
  wrap.append(label, box);
  if (def.hint) { const h = el('p', 'field__hint', def.hint); h.id = `${id}-hint`; input.setAttribute('aria-describedby', h.id); wrap.append(h); }
  wrap.append(err);
  input.addEventListener('input', () => clearFieldError(wrap));
  input.addEventListener('change', () => clearFieldError(wrap));
  return { wrap, input, get: () => input.value, hintEl: wrap.querySelector('.field__hint') };
}

/**
 * Form dialog. `fields` = defs, `submit(values)` does the API call and may throw ApiError.
 * A server error with a field name shakes that field; others show above the buttons, because the
 * open dialog covers the toast. If the session has expired, the form comes back after sign-in.
 * Resolves true when saved, null when cancelled.
 */
function formDialog({ title, fields, okLabel = 'Save', validate, submit, onBuilt, danger }) {
  $('#dialog-title').textContent = title;
  const body = $('#dialog-body'); body.replaceChildren();
  const built = {};
  for (const def of fields) { built[def.name] = buildField(def); body.append(built[def.name].wrap); }
  onBuilt?.(built);
  const ok = $('#dialog-ok'); ok.textContent = okLabel; ok.disabled = false;
  clearFeedback($('#dialog-status'));

  dialogSubmit = async () => {
    const values = Object.fromEntries(Object.entries(built).map(([k, f]) => [k, f.get()]));
    const problem = validate?.(values);
    if (problem) { showFieldError(built[problem.field].wrap, problem.message); return; }
    ok.disabled = true;
    clearFeedback($('#dialog-status'));
    try {
      await submit(values);
      closeDialog(true);
    } catch (error) {
      ok.disabled = false;
      if (error.field && built[error.field]) showFieldError(built[error.field].wrap, error.message);
      else if (!dialogParked) {
        setFeedback($('#dialog-status'), error.message, 'error');
        $('#dialog-status').scrollIntoView({ block: 'nearest' });
      }
    }
  };
  openDialog();
  const first = body.querySelector('input:not([readonly]), select, textarea');
  first?.focus();
  return new Promise((resolve) => { dialogDone = resolve; });
}
dialogForm.addEventListener('submit', (event) => { event.preventDefault(); dialogSubmit?.(); });

function confirmDialog({ title, text, okLabel }) {
  $('#dialog-title').textContent = title;
  const body = $('#dialog-body'); body.replaceChildren(el('p', 'dialog__text', text));
  const ok = $('#dialog-ok'); ok.textContent = okLabel; ok.disabled = false;
  clearFeedback($('#dialog-status'));
  dialogSubmit = () => closeDialog(true);
  openDialog();
  $('#dialog-cancel').focus();                   // the safe choice is focused first
  return new Promise((resolve) => { dialogDone = resolve; });
}

// --- formatting -----------------------------------------------------------------------------
const fmtDate = new Intl.DateTimeFormat('en-PH', {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
});
const fmtTime = new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
});
const dateTimeInputFormat = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Manila',
});
const asDate = (iso) => {
  const value = String(iso ?? '');
  const zoned = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}+08:00`;
  return new Date(zoned);
};
/** [date, time] of an event, for two lines in a table cell. */
function when(e) {
  const start = asDate(e.starts_at); const day = fmtDate.format(start);
  let time = fmtTime.format(start);
  if (e.ends_at) {
    const end = asDate(e.ends_at); const endDay = fmtDate.format(end);
    time += ` to ${endDay === day ? '' : `${endDay}, `}${fmtTime.format(end)}`;
  }
  return [day, time];
}
const toInput = (iso) => {
  if (!iso) return '';
  const value = String(iso);
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return value.slice(0, 16);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    dateTimeInputFormat.formatToParts(date).map(({ type, value: part }) => [type, part]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};
const manilaTimestamp = (value) => new Date(`${value}:00+08:00`).getTime();

// --- views ---------------------------------------------------------------------------------
const view = $('#view');
let current = 'overview';
let me = null;                                 // {username, display_name, role} of who is signed in
const isMain = () => me?.role === 'main_admin';
const roleName = (role) => (role === 'main_admin' ? 'Main admin' : 'Staff');
let showRun = 0;                               // only the newest show() may draw
let buildingsCache = [];
let serviceOfficeId = null;
let serviceSection = 'offices';

async function loadBuildings() { buildingsCache = await api('GET', '/buildings'); return buildingsCache; }
const buildingOptions = (blank) => [...(blank ? [{ value: '', label: blank }] : []), ...buildingsCache.map((b) => ({ value: b.id, label: b.name }))];

function errorBox(message, retry) {
  const box = el('div', 'error-box');
  box.append(mascot('admin_error', 'error'));
  const head = el('div', 'error-box__head');
  const i = el('span'); i.style.display = 'contents'; i.innerHTML = icon('triangle-alert', { size: 24 });
  head.append(i, document.createTextNode(message));
  const again = withIcon('rotate-cw', 'Try again'); again.addEventListener('click', retry);
  box.append(head, again);
  return box;
}
function metaItem(iconName, text) {
  const s = el('span'); const i = el('span'); i.style.display = 'contents'; i.innerHTML = icon(iconName, { size: 20 });
  s.append(i, document.createTextNode(text)); return s;
}
function pageHead(title, text, ...actions) {
  const head = el('header', 'page-head'); const words = el('div');
  words.append(el('h1', undefined, title));
  if (text) words.append(el('p', 'muted', text));
  const side = el('div', 'page-head__side'); side.append(...actions);
  head.append(words, side);
  return head;
}
function mount(...nodes) {
  const focused = view.contains(document.activeElement) ? document.activeElement : null;
  view.replaceChildren(...nodes);
  if (focused && focused !== view) (document.getElementById(focused.id) ?? view).focus({ preventScroll: true });
}
function skeleton() {
  const box = el('div', 'skeleton'); box.setAttribute('role', 'status');
  box.append(el('span', 'sr-only', 'Loading'), el('i'), el('i'), el('i'));
  return box;
}

/** Two stacked lines in a table cell; the second one is muted. */
function lines(first, second) {
  const box = el('div'); box.append(el('span', 'cell-main', first));
  if (second) box.append(el('span', 'cell-sub', second));
  return box;
}
function named(iconName, first, second) {
  const box = el('div', 'cell-name'); box.append(iconTile(iconName), lines(first, second));
  return box;
}
const status = (kind, text) => el('span', `status status--${kind}`, text);

const searches = {};                           // what was typed in each table's search box, kept after a save
/**
 * A card with a table. `row(item)` returns one string or element per column; the last one holds the
 * buttons. The roles are written out because on a phone CSS turns the rows into blocks.
 */
function tableCard({ title, columns, items, row, side = [], empty }) {
  const card = el('section', 'card'); const head = el('div', 'card__head');
  const heading = el('h2', undefined, title); heading.append(el('span', 'count', String(items.length)));
  const tools = el('div', 'card__tools');
  head.append(heading, tools); card.append(head);
  if (!items.length) { tools.append(...side); card.append(typeof empty === 'string' ? el('p', 'empty', empty) : empty); return card; }

  const table = el('table', 'table'); table.setAttribute('role', 'table'); table.setAttribute('aria-label', title);
  const make = (tag, role, className) => { const n = el(tag, className); n.setAttribute('role', role); return n; };
  const thead = make('thead', 'rowgroup'); const headRow = make('tr', 'row');
  for (const name of [...columns, 'Actions']) { const th = make('th', 'columnheader'); th.scope = 'col'; th.append(name === 'Actions' ? el('span', 'sr-only', name) : name); headRow.append(th); }
  thead.append(headRow);
  const tbody = make('tbody', 'rowgroup');
  for (const item of items) {
    const tr = make('tr', 'row');
    row(item).forEach((value, i) => {
      const td = make('td', 'cell', i === columns.length ? 'table__actions' : undefined);
      if (value) td.append(value);
      if (i && i < columns.length) td.dataset.label = columns[i];
      tr.append(td);
    });
    tbody.append(tr);
  }
  table.append(thead, tbody);

  const search = el('label', 'search'); search.innerHTML = icon('search', { size: 18 });
  const input = el('input'); input.type = 'search'; input.placeholder = 'Search'; input.autocomplete = 'off';
  input.setAttribute('aria-label', `Search ${title.toLowerCase()}`); input.value = searches[title] ?? '';
  const note = el('p', 'empty'); note.setAttribute('role', 'status');
  const filter = () => {
    searches[title] = input.value;
    const query = input.value.trim().toLowerCase(); let shown = 0;
    for (const tr of tbody.rows) { tr.hidden = !tr.textContent.toLowerCase().includes(query); shown += !tr.hidden; }
    table.hidden = !shown;
    note.textContent = shown ? '' : `Nothing matches "${input.value.trim()}".`;
  };
  input.addEventListener('input', filter); search.append(input); filter();
  tools.append(search, ...side);
  card.append(table, note);
  return card;
}

/** A pill with two or more choices, such as Rooms / Offices. */
function segments(label, options, selected, choose) {
  const box = el('div', 'segments'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const b = el('button', 'segment', text); b.type = 'button'; b.id = `segment-${value}`;
    b.setAttribute('aria-pressed', String(value === selected));
    b.addEventListener('click', () => choose(value));
    box.append(b);
  }
  return box;
}

const views = {
  overview: viewOverview, events: viewEvents, rooms: viewRooms, buildings: viewBuildings, services: viewServices, accounts: viewAccounts,
};
/** Load a tab and draw it. Reloading the tab you are on keeps the old content until the new one is ready. */
async function show(name) {
  const run = ++showRun;
  if (name !== 'rooms') directoryStaffOfficeId = null;
  if (name !== current || !view.childElementCount) { mount(skeleton()); window.scrollTo(0, 0); }
  current = name;
  document.querySelectorAll('.tab').forEach((t) => {
    const on = t.dataset.view === name;
    t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
  });
  view.setAttribute('aria-labelledby', `tab-${name}`);
  try {
    await loadBuildings();
    const nodes = await views[name]();
    if (run === showRun) mount(...nodes);
  } catch (error) {
    if (run === showRun && error.status !== 401) mount(errorBox(error.message || 'Could not load.', () => show(name)));
  }
}

// ---- Overview ----
const manilaHour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Manila' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function openDirectory(section, buildingId = '') {
  directorySection = section; roomFilter = String(buildingId); show('rooms');
}

async function viewOverview() {
  const [eventData, rooms, offices, services] = await Promise.all([
    loadEvents().catch((error) => { if (error.status === 401) throw error; return { error }; }),   // a broken calendar must not hide the rest
    api('GET', '/directory/rooms'), api('GET', '/directory/offices'), api('GET', '/services'),
  ]);
  const hour = Number(manilaHour.format(new Date()));
  const grid = el('div', 'overview');
  grid.append(
    openNowCard(services),
    totals(eventData, rooms, offices, services),
    ...directoryCards(rooms, offices),
    eventData.error
      ? errorBox(eventData.error.message, () => show('overview'))
      : upcomingCard(eventData),
  );
  return [
    pageHead(
      `Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}`,
      'Here is what visitors can find on the kiosk right now.',
    ),
    grid,
  ];
}

function openNowCard(services) {
  const card = el('section', 'card'); const head = el('div', 'card__head');
  const edit = withIcon('clock-3', 'Edit hours', 'btn btn--small', 16);
  edit.addEventListener('click', () => { serviceSection = 'offices'; show('services'); });
  head.append(el('h2', undefined, 'Offices open now'), edit);
  const open = services.filter(isOfficeOpenNow);
  const figure = el('p', 'figure', String(open.length)); figure.append(el('small', undefined, ` of ${services.length}`));
  const list = el('ul', 'minis');
  for (const office of services.slice(0, 4)) {
    const li = el('li', 'mini');
    li.append(
      el('p', 'mini__name', office.name),
      el('p', 'mini__sub', `${clock(office.open_hour)} to ${clock(office.close_hour)}`),
      open.includes(office) ? status('ok', 'Open') : status('off', 'Closed'),
    );
    list.append(li);
  }
  card.append(head, figure, list);
  return card;
}

function totals(eventData, rooms, offices, services) {
  const box = el('section', 'card totals'); box.setAttribute('aria-label', 'Totals');
  const tile = (iconName, label, value, note, go, className = '') => {
    const b = el('button', `total ${className}`); b.type = 'button';
    const top = el('span', 'total__top'); top.append(el('span', undefined, label), iconTile(iconName));
    b.append(top, el('span', 'figure', String(value)), el('span', 'total__note', note));
    b.addEventListener('click', go);
    return b;
  };
  const upcoming = eventData.upcoming;
  const staff = offices.reduce((sum, office) => sum + office.staff.length, 0);
  box.append(
    tile('calendar', 'Upcoming events', upcoming?.length ?? '–', upcoming?.length ? `Next: ${when(upcoming[0])[0]}` : upcoming ? 'Nothing scheduled' : 'Could not load', () => show('events'), 'total--main'),
    tile('door-open', 'Rooms', rooms.length, `in ${plural(new Set(rooms.map((r) => r.building_id)).size, 'building')}`, () => openDirectory('rooms')),
    tile('users', 'Offices', offices.length, `${plural(staff, 'staff member')} listed`, () => openDirectory('offices')),
    tile('clipboard-list', 'Services', services.reduce((sum, office) => sum + office.services.length, 0), `from ${plural(services.length, 'office')}`, () => { serviceSection = 'offices'; show('services'); }),
  );
  return box;
}

/** The bars show the buildings with the most entries; the coverage card names the ones with none. */
function directoryCards(rooms, offices) {
  const counted = buildingsCache.map((b) => ({
    ...b,
    rooms: rooms.filter((r) => r.building_id === b.id).length,
    offices: offices.filter((o) => o.building_id === b.id).length,
  }));
  const listed = counted.filter((b) => b.rooms + b.offices).sort((a, b) => b.rooms + b.offices - a.rooms - a.offices);
  const missing = counted.filter((b) => !(b.rooms + b.offices));

  const chart = el('section', 'card'); const head = el('div', 'card__head');
  const legend = el('p', 'legend'); legend.append(el('span', 'key key--rooms', 'Rooms'), el('span', 'key key--offices', 'Offices'));
  head.append(el('h2', undefined, 'Directory by building'), legend);
  const bars = el('ul', 'bars'); const most = Math.max(1, ...listed.map((b) => b.rooms + b.offices));
  for (const b of listed.slice(0, 7)) {
    const li = el('li'); const go = el('button', 'bar-row'); go.type = 'button';
    go.setAttribute('aria-label', `${b.name}: ${plural(b.rooms, 'room')}, ${plural(b.offices, 'office')}`);
    go.title = `${plural(b.rooms, 'room')}, ${plural(b.offices, 'office')}`;
    const track = el('span', 'bar-row__track');
    for (const kind of ['rooms', 'offices']) {
      if (!b[kind]) continue;
      const bar = el('span', `bar bar--${kind}`); bar.style.width = `${(b[kind] / most) * 100}%`; track.append(bar);
    }
    go.append(el('span', 'bar-row__name', b.name.replace(/ Building$/, '')), track, el('span', 'bar-row__value', String(b.rooms + b.offices)));
    go.addEventListener('click', () => openDirectory(b.rooms ? 'rooms' : 'offices', b.id));
    li.append(go); bars.append(li);
  }
  chart.append(head, listed.length ? bars : el('p', 'empty', 'No rooms or offices listed yet.'));

  const cover = el('section', 'card'); const coverHead = el('div', 'card__head'); coverHead.append(el('h2', undefined, 'Building directories'));
  const meter = el('div', 'meter'); meter.setAttribute('aria-hidden', 'true');
  const fill = el('span'); fill.style.width = `${(listed.length / Math.max(1, counted.length)) * 100}%`; meter.append(fill);
  const text = el('p', 'meter-text'); text.append(el('strong', undefined, `${listed.length} of ${counted.length}`), ' buildings have rooms or offices listed');
  cover.append(coverHead, meter, text);
  if (missing.length && !isMain()) cover.append(el('p', 'muted small', `Nothing listed yet: ${missing.map((b) => b.name).join(', ')}.`));
  else if (missing.length) {
    const chips = el('ul', 'chips');
    for (const b of missing) {
      const chip = withIcon('plus', b.name, 'chip', 16); chip.setAttribute('aria-label', `Add rooms to ${b.name}`);
      chip.addEventListener('click', () => { openDirectory('rooms', b.id); editDirectoryRoom(); });
      const li = el('li'); li.append(chip); chips.append(li);
    }
    cover.append(el('p', 'muted small', 'Nothing listed yet. Choose one to add its first room.'), chips);
  }
  return [chart, cover];
}

function upcomingCard(data) {
  const card = tableCard({
    title: 'Upcoming events',
    items: data.upcoming,
    side: addEventButton(data),
    empty: emptyState(data.isConnectedFeed ? 'No upcoming events in the connected calendar.' : 'No upcoming events. Add one and it shows on the kiosk right away.'),
    columns: ['Event', 'When', 'Place', 'Status'],
    row: (e) => eventCells(e).filter((_, i) => i !== 3),   // no room for the organizer here
  });
  card.classList.add('overview__wide');
  return card;
}

// ---- Events ----
async function loadEvents() {
  const response = await fetch('/api/events');
  if (!response.ok) throw new Error(`Could not load the active events feed (${response.status}).`);
  const feed = await response.json();
  if (!feed || !Array.isArray(feed.items)) throw new Error('The active events feed returned invalid data.');
  const hasExternalSource = feed.source === 'google_calendar' || feed.source === 'ical';
  const isConnectedFeed = hasExternalSource && feed.calendar_status !== 'fallback';
  const events = isConnectedFeed
    ? feed.items.map((event) => ({ ...event, location_text: event.venue_label, is_published: true }))
    : await api('GET', '/events');
  const now = new Date();
  const isPast = (e) => (e.ends_at ? asDate(e.ends_at) : new Date(asDate(e.starts_at).getTime() + 3 * 3600e3)) < now;
  return {
    source: feed.source,
    isConnectedFeed,
    upcoming: events.filter((e) => !isPast(e)).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    past: events.filter(isPast),
  };
}
function addEventButton({ source, isConnectedFeed }) {
  const google = isConnectedFeed && source === 'google_calendar';
  if (isConnectedFeed && !google) return [];
  const add = withIcon('plus', 'Add event', 'btn btn--solid');
  add.addEventListener('click', () => editEvent(undefined, google));
  return [add];
}
const eventsCard = (title, items, side, empty) => tableCard({
  title, items, side, empty, columns: ['Event', 'When', 'Place', 'Organizer', 'Status'], row: eventCells,
});

async function viewEvents() {
  const data = await loadEvents();
  const { source, isConnectedFeed, upcoming, past } = data;
  const note = !isConnectedFeed
    ? 'Events and announcements in the kiosk bulletin.'
    : source === 'google_calendar'
      ? 'Showing the kiosk’s active feed. Google Calendar events can be added here; timed events can also be edited. All-day event details must be edited in Google Calendar. Deletion is permanent.'
      : 'Showing the kiosk’s active feed. Events from the connected calendar are read-only here.';
  const nodes = [
    pageHead('Events', note, ...addEventButton(data)),
    eventsCard('Upcoming', upcoming, [], emptyState(isConnectedFeed
      ? 'No upcoming events in the connected calendar.'
      : 'No upcoming events. Add one and it shows on the kiosk right away.')),
  ];
  if (past.length) nodes.push(eventsCard('Past events', past, [], ''));
  return nodes;
}
function emptyState(message) {
  const state = el('div', 'empty');
  state.append(mascot('admin_empty', 'empty'), el('p', undefined, message));
  return state;
}

function eventCells(e) {
  const googleEvent = e.source === 'google_calendar';
  const place = [e.building_name, e.location_text].filter(Boolean);
  const state = el('div');
  state.append(e.status === 'confirmed' ? status('ok', 'Confirmed') : status('wait', 'Tentative'));
  if (!e.is_published) state.append(status('off', 'Hidden from the kiosk'));
  const actions = el('div', 'row__actions');
  if (e.source !== 'ical') {
    if (!googleEvent || !e.all_day) actions.append(editButton(e.title, () => editEvent(e)));
    actions.append(deleteButton(e.title, () => removeEvent(e, googleEvent)));
  }
  return [
    named('calendar', e.title, e.category === 'announcement' ? 'Announcement' : 'Event'),
    lines(...when(e)), place.length ? lines(...place) : '', e.organizer, state, actions,
  ];
}

async function removeEvent(e, googleEvent) {
  const confirmed = await confirmDialog(googleEvent
    ? {
        title: 'Delete this Google Calendar event?',
        text: `"${e.title}" will be permanently deleted from Google Calendar and removed from the kiosk. This cannot be undone.`,
        okLabel: 'Delete permanently',
      }
    : {
        title: 'Delete this event?',
        text: `"${e.title}" will be removed from the kiosk and cannot be brought back. To keep it but hide it, use Edit and turn off "Show on the kiosk".`,
        okLabel: 'Delete event',
      });
  if (!confirmed) return;
  const path = googleEvent
    ? `/events/google-calendar/${encodeURIComponent(e.id)}`
    : `/events/${e.id}`;
  try {
    await api('DELETE', path);
    toast(googleEvent ? 'Event deleted from Google Calendar.' : 'Event deleted.');
    show(current);
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function editEvent(e, createGoogleEvent = false) {
  const googleEvent = createGoogleEvent || e?.source === 'google_calendar';
  const isAdding = !e;
  const fields = [
    { name: 'title', label: 'Title', maxlength: 200, value: e?.title, autocomplete: 'off' },
    { name: 'category', label: 'Type', type: 'select', options: [{ value: 'event', label: 'Event' }, { value: 'announcement', label: 'Announcement' }], value: e?.category ?? 'event' },
    { name: 'starts_at', label: 'Starts', type: 'datetime-local', value: toInput(e?.starts_at) },
    { name: 'ends_at', label: googleEvent ? 'Ends' : 'Ends (optional)', type: 'datetime-local', value: toInput(e?.ends_at) },
    ...(!googleEvent || isAdding ? [
      { name: 'building_id', label: 'Building (optional)', type: 'select', options: buildingOptions('No building selected'), value: e?.building_id ?? '', hint: 'Choose a campus building, then enter the room or venue below.' },
    ] : []),
    { name: 'location_text', label: isAdding ? 'Room or venue (optional)' : 'Place (optional)', maxlength: 160, value: e?.location_text, hint: isAdding ? 'Enter a room number or venue name, such as "Room 101" or "Covered court".' : 'For spots that are not a building, such as "Covered court".', autocomplete: 'off' },
    { name: 'description', label: 'Details (optional)', type: 'textarea', maxlength: 4000, value: e?.description },
    ...(googleEvent ? [] : [
      { name: 'organizer', label: 'Organizer', maxlength: 120, value: e?.organizer ?? 'SASO', autocomplete: 'off' },
    ]),
    ...(googleEvent ? [] : [
      { name: 'status', label: 'Schedule status', type: 'select', options: [{ value: 'tentative', label: 'Tentative' }, { value: 'confirmed', label: 'Confirmed' }], value: e?.status ?? 'tentative' },
    ]),
    ...(googleEvent ? [] : [
      { name: 'is_published', label: 'Show on the kiosk', type: 'checkbox', value: e ? e.is_published : true },
    ]),
  ];
  const saved = await formDialog({
    title: e ? 'Edit event' : 'Add event', okLabel: e ? 'Save changes' : 'Add event',
    fields,
    onBuilt: (f) => {
      if (isAdding) f.starts_at.input.min = toInput(new Date().toISOString());
    },
    validate: (v) => {
      if (!v.title.trim()) return { field: 'title', message: 'Enter a title.' };
      if (!v.starts_at) return { field: 'starts_at', message: 'Choose a start date and time.' };
      if (isAdding) {
        const startsAt = manilaTimestamp(v.starts_at);
        if (!Number.isFinite(startsAt) || startsAt <= Date.now()) {
          return { field: 'starts_at', message: 'Choose a start date and time in the future.' };
        }
      }
      if (googleEvent && !v.ends_at) return { field: 'ends_at', message: 'Choose an end date and time.' };
      if (v.ends_at && v.ends_at < v.starts_at) return { field: 'ends_at', message: 'The end time is before the start.' };
    },
    submit: (v) => {
      const body = { ...v, ends_at: v.ends_at || null };
      if (googleEvent) {
        if (!e) {
          body.building_id = v.building_id ? Number(v.building_id) : null;
          return api('POST', '/events/google-calendar', body);
        }
        return api('PUT', `/events/google-calendar/${encodeURIComponent(e.id)}`, body);
      }
      body.building_id = v.building_id ? Number(v.building_id) : null;
      return e ? api('PUT', `/events/${e.id}`, body) : api('POST', '/events', body);
    },
  });
  if (saved) {
    toast(googleEvent
      ? (e ? 'Google Calendar event updated.' : 'Google Calendar event added.')
      : (e ? 'Event saved.' : 'Event added.'));
    show(current);
  }
}

// ---- Rooms & offices ----
let roomFilter = '';
let directorySection = 'rooms';
let directoryStaffOfficeId = null;

function roomBuildingFilter(label) {
  const filter = el('div', 't-input control control--filter');
  const select = el('select'); select.id = 'building-filter';
  select.setAttribute('aria-label', label);
  for (const option of buildingOptions('All buildings')) {
    const node = el('option', undefined, option.label);
    node.value = String(option.value);
    select.append(node);
  }
  select.value = roomFilter;
  select.addEventListener('change', () => {
    roomFilter = select.value;
    show('rooms');
  });
  filter.append(select);
  return filter;
}

async function viewRooms() {
  return directoryStaffOfficeId ? viewDirectoryStaff() : viewKioskDirectory();
}

async function viewKioskDirectory() {
  const query = roomFilter ? `?building_id=${roomFilter}` : '';
  const items = directorySection === 'rooms'
    ? await api('GET', `/directory/rooms${query}`)
    : await api('GET', `/directory/offices${query}`);
  const filter = roomBuildingFilter('Filter kiosk directory by building');
  const isRoomSection = directorySection === 'rooms';
  const add = withIcon('plus', isRoomSection ? 'Add room' : 'Add office', 'btn btn--solid');
  add.addEventListener('click', () => {
    if (isRoomSection) editDirectoryRoom();
    else editDirectoryOffice();
  });
  const where = buildingsCache.find((b) => String(b.id) === roomFilter)?.name;
  const card = isRoomSection
    ? { title: 'Rooms', columns: ['Room', 'Building', 'Floor', 'Staff'], row: directoryRoomCells, empty: where ? `No rooms listed for ${where} yet.` : 'No rooms listed yet.' }
    : { title: 'Offices', columns: ['Office', 'Building', 'Floor', 'Staff'], row: directoryOfficeCells, empty: where ? `No offices listed for ${where} yet.` : 'No offices listed yet.' };
  return [
    pageHead('Rooms & offices', `These rooms, offices, floors, and staff appear in the kiosk building panel.${isRoomSection && !isMain() ? ' Only the main admin can change rooms.' : ''}`, ...(isRoomSection && !isMain() ? [] : [add])),
    directorySectionTabs(),
    tableCard({ ...card, items, side: [filter] }),
  ];
}

const directorySectionTabs = () => segments('Kiosk directory', [['rooms', 'Rooms'], ['offices', 'Offices']], directorySection, (section) => {
  directorySection = section;
  directoryStaffOfficeId = null;
  show('rooms');
});

function directoryRoomCells(room) {
  const actions = el('div', 'row__actions');
  if (isMain()) actions.append(editButton(room.name, () => editDirectoryRoom(room)), deleteButton(room.name, async () => {
    if (!await confirmDialog({
      title: 'Remove this kiosk room?',
      text: `"${room.name}" will be removed from the kiosk building panel.`,
      okLabel: 'Remove room',
    })) return;
    try {
      await api('DELETE', `/directory/rooms/${room.id}`);
      toast('Kiosk room removed.');
      show('rooms');
    } catch (error) {
      toast(error.message, 'error');
    }
  }));
  return [named('door-open', room.name), room.building_name, room.floor, room.faculty.join(', '), actions];
}

async function editDirectoryRoom(room) {
  const saved = await formDialog({
    title: room ? 'Edit kiosk room' : 'Add kiosk room',
    okLabel: room ? 'Save changes' : 'Add room',
    fields: [
      {
        name: 'building_id',
        label: 'Building',
        type: 'select',
        options: buildingOptions(room ? null : 'Choose a building'),
        value: room?.building_id ?? (roomFilter || ''),
        hint: room ? 'Change this to move the kiosk listing to another building.' : undefined,
      },
      { name: 'name', label: 'Room name', maxlength: 255, value: room?.name, autocomplete: 'off' },
      { name: 'floor', label: 'Floor (optional)', maxlength: 60, value: room?.floor, autocomplete: 'off' },
      { name: 'sort_order', label: 'Display order', type: 'number', value: room?.sort_order ?? 0 },
    ],
    onBuilt: (fields) => {
      if (!room) return;
      const hint = fields.building_id.hintEl;
      const base = hint.textContent;
      fields.building_id.input.addEventListener('change', () => {
        const building = buildingsCache.find(
          (item) => String(item.id) === fields.building_id.input.value,
        );
        hint.textContent = Number(fields.building_id.input.value) !== room.building_id && building
          ? `Moves from ${room.building_name} to ${building.name}.`
          : base;
      });
    },
    validate: (values) => {
      if (!values.building_id) return { field: 'building_id', message: 'Choose a building.' };
      if (!values.name.trim()) return { field: 'name', message: 'Enter a room name.' };
    },
    submit: (values) => {
      const body = {
        building_id: Number(values.building_id),
        name: values.name,
        floor: values.floor,
        sort_order: Number(values.sort_order || 0),
      };
      return room
        ? api('PATCH', `/directory/rooms/${room.id}`, body)
        : api('POST', '/directory/rooms', body);
    },
  });
  if (saved) {
    toast(room ? 'Kiosk room saved.' : 'Kiosk room added.');
    show('rooms');
  }
}

function directoryOfficeCells(office) {
  const actions = el('div', 'row__actions');
  const staff = withIcon('users', 'Staff', 'btn btn--small', 16);
  staff.setAttribute('aria-label', `Manage staff for ${office.name}`);
  staff.addEventListener('click', () => {
    directoryStaffOfficeId = office.id;
    show('rooms');
  });
  actions.append(staff, editButton(office.name, () => editDirectoryOffice(office)), deleteButton(office.name, async () => {
    if (!await confirmDialog({
      title: 'Remove this kiosk office?',
      text: `"${office.name}" and its ${office.staff.length} listed staff members will be removed from the kiosk building panel.`,
      okLabel: 'Remove office',
    })) return;
    try {
      await api('DELETE', `/directory/offices/${encodeURIComponent(office.id)}`);
      toast('Kiosk office removed.');
      show('rooms');
    } catch (error) {
      toast(error.message, 'error');
    }
  }));
  return [named('building-2', office.name), office.building_name, office.floor, String(office.staff.length), actions];
}

async function editDirectoryOffice(office) {
  const saved = await formDialog({
    title: office ? 'Edit kiosk office' : 'Add kiosk office',
    okLabel: office ? 'Save changes' : 'Add office',
    fields: [
      {
        name: 'building_id',
        label: 'Building',
        type: 'select',
        options: buildingOptions(office ? null : 'Choose a building'),
        value: office?.building_id ?? (roomFilter || ''),
        hint: office ? 'Changing the building moves its listed staff with it.' : undefined,
      },
      { name: 'name', label: 'Office name', maxlength: 200, value: office?.name, autocomplete: 'off' },
      { name: 'floor', label: 'Floor (optional)', maxlength: 60, value: office?.floor, autocomplete: 'off' },
      { name: 'sort_order', label: 'Display order', type: 'number', value: office?.sort_order ?? 0 },
    ],
    onBuilt: (fields) => {
      if (!office) return;
      const hint = fields.building_id.hintEl;
      const base = hint.textContent;
      fields.building_id.input.addEventListener('change', () => {
        const building = buildingsCache.find(
          (item) => String(item.id) === fields.building_id.input.value,
        );
        hint.textContent = Number(fields.building_id.input.value) !== office.building_id && building
          ? `Moves from ${office.building_name} to ${building.name}. Its staff move with it.`
          : base;
      });
    },
    validate: (values) => {
      if (!values.building_id) return { field: 'building_id', message: 'Choose a building.' };
      if (!values.name.trim()) return { field: 'name', message: 'Enter an office name.' };
    },
    submit: (values) => {
      const body = {
        building_id: Number(values.building_id),
        name: values.name,
        floor: values.floor,
        sort_order: Number(values.sort_order || 0),
      };
      return office
        ? api('PATCH', `/directory/offices/${encodeURIComponent(office.id)}`, body)
        : api('POST', '/directory/offices', body);
    },
  });
  if (saved) {
    toast(office ? 'Kiosk office saved.' : 'Kiosk office added.');
    show('rooms');
  }
}

async function viewDirectoryStaff() {
  const offices = await api('GET', '/directory/offices');
  const office = offices.find((item) => item.id === directoryStaffOfficeId);
  if (!office) {
    directoryStaffOfficeId = null;
    throw new ApiError(404, 'That kiosk office no longer exists. Reload the directory.');
  }
  const back = withIcon('chevron-left', 'All offices');
  back.addEventListener('click', () => {
    directoryStaffOfficeId = null;
    show('rooms');
  });
  const add = withIcon('plus', 'Add staff member', 'btn btn--solid');
  add.addEventListener('click', () => editDirectoryStaff(office));
  return [
    pageHead(office.name, `Staff shown in the kiosk listing for this office in ${office.building_name}.`, back, add),
    tableCard({
      title: 'Staff',
      columns: ['Name', 'Rank', 'Email'],
      items: office.staff,
      row: (member) => directoryStaffCells(office, member),
      empty: 'No staff listed for this office yet.',
    }),
  ];
}

function directoryStaffCells(office, member) {
  const actions = el('div', 'row__actions');
  actions.append(editButton(member.name, () => editDirectoryStaff(office, member)), deleteButton(member.name, async () => {
    if (!await confirmDialog({
      title: 'Remove this staff member?',
      text: `${member.name} will no longer appear under ${office.name} in the kiosk.`,
      okLabel: 'Remove staff member',
    })) return;
    try {
      await api('DELETE', `/directory/staff/${member.id}`);
      toast('Staff member removed.');
      show('rooms');
    } catch (error) {
      toast(error.message, 'error');
    }
  }));
  return [named('users', member.name, member.position), member.rank, member.email, actions];
}

async function editDirectoryStaff(office, member) {
  const saved = await formDialog({
    title: member ? 'Edit directory staff member' : `Add staff to ${office.name}`,
    okLabel: member ? 'Save changes' : 'Add staff member',
    fields: [
      { name: 'name', label: 'Name', maxlength: 150, value: member?.name, autocomplete: 'name' },
      { name: 'rank', label: 'Rank (optional)', maxlength: 120, value: member?.rank },
      { name: 'position', label: 'Position (optional)', maxlength: 200, value: member?.position },
      { name: 'email', label: 'Email (optional)', type: 'email', maxlength: 254, value: member?.email },
      { name: 'avatar', label: 'Photo URL (optional)', maxlength: 500, value: member?.avatar },
      { name: 'specializations', label: 'Field of specialization (optional)', type: 'textarea', maxlength: 4000, value: member?.specializations?.join('\n'), hint: 'Put each specialization on a separate line.' },
      { name: 'education', label: 'Educational background (optional)', type: 'textarea', maxlength: 4000, value: member?.education?.join('\n'), hint: 'Put each qualification on a separate line.' },
      { name: 'sort_order', label: 'Display order', type: 'number', value: member?.sort_order ?? office.staff.length + 1 },
    ],
    validate: (values) => (
      values.name.trim() ? null : { field: 'name', message: 'Enter a staff member’s name.' }
    ),
    submit: (values) => {
      const body = {
        name: values.name,
        rank: values.rank || null,
        position: values.position || null,
        email: values.email || null,
        avatar: values.avatar || null,
        specializations: values.specializations.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        education: values.education.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        sort_order: Number(values.sort_order || 0),
      };
      return member
        ? api('PATCH', `/directory/staff/${member.id}`, body)
        : api('POST', `/directory/offices/${encodeURIComponent(office.id)}/staff`, body);
    },
  });
  if (saved) {
    toast(member ? 'Directory staff saved.' : 'Staff member added.');
    show('rooms');
  }
}

// ---- Buildings ----
async function viewBuildings() {
  return [
    pageHead('Buildings', isMain()
      ? 'Rename a building or change its description. The map keeps working after a rename, because it finds each building by its 3D object, not its name.'
      : 'The buildings on the kiosk map. Only the main admin can change them.'),
    tableCard({
      title: 'All buildings',
      columns: ['Building', 'Description', 'Rooms', '3D map'],
      items: buildingsCache,
      row: buildingCells,
      empty: 'No buildings in the database yet.',
    }),
  ];
}
function buildingCells(b) {
  const actions = el('div', 'row__actions');
  if (isMain()) actions.append(editButton(b.name, () => editBuilding(b)));
  const link = b.spline_object_name ? status('ok', 'Linked') : status('off', 'Not linked');
  link.title = b.spline_object_name ? `3D object: ${b.spline_object_name}` : 'Not linked to the 3D map';
  return [named('building-2', b.name), b.description ? el('p', 'clamp', b.description) : '', String(b.room_count), link, actions];
}
async function editBuilding(b) {
  const saved = await formDialog({
    title: 'Edit building',
    fields: [
      { name: 'name', label: 'Name', maxlength: 120, value: b.name, autocomplete: 'off' },
      { name: 'description', label: 'Description (optional)', type: 'textarea', maxlength: 4000, value: b.description },
      { name: 'object', label: '3D object name', value: b.spline_object_name ?? 'Not linked', readonly: true, hint: 'Set in Blender. This is what links the building to the map, so it is not editable here.' },
    ],
    validate: (v) => (v.name.trim() ? null : { field: 'name', message: 'A building needs a name.' }),
    submit: (v) => api('PATCH', `/buildings/${b.id}`, { name: v.name, description: v.description }),
  });
  if (saved) { toast('Building saved.'); show('buildings'); }
}

// ---- Services & requirements ----
const serviceSectionTabs = () => segments('Services', [['offices', 'Offices & services'], ['guide', 'Clearance guide']], serviceSection, (section) => {
  serviceSection = section; show('services');
});

async function viewServices() {
  if (serviceSection === 'guide') return viewGuides();
  const offices = await api('GET', '/services');
  if (!offices.length) {
    serviceOfficeId = null;
    const card = el('section', 'card'); card.append(emptyState('No offices are available to manage yet.'));
    return [pageHead('Services', 'Edit the service information for each office.'), serviceSectionTabs(), card];
  }
  return servicesPage(offices);
}

function servicesPage(offices) {
  const office = offices.find((item) => item.id === serviceOfficeId) ?? offices[0];
  serviceOfficeId = office.id;
  const section = el('section', 'card');
  section.id = `service-panel-${office.id}`;
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', `service-tab-${office.id}`);
  section.tabIndex = 0;
  const head = el('div', 'card__head');
  const add = withIcon('plus', 'Add service', 'btn btn--solid');
  add.addEventListener('click', () => editService(office));
  const editHours = withIcon('clock-3', 'Edit hours & location');
  editHours.setAttribute('aria-label', `Edit hours and location of ${office.name}`);
  editHours.addEventListener('click', () => editOfficeHours(office));
  const buttons = el('div', 'card__tools');
  buttons.append(editHours, add);
  head.append(el('h2', undefined, office.name), buttons);
  const officeMeta = el('div', 'row__meta');
  officeMeta.append(
    metaItem('clock-3', office.hours_label),
    metaItem('map-pin', [office.building_name, office.room_or_floor].filter(Boolean).join(', ')),
  );
  section.append(head, officeMeta);
  if (office.services.length) {
    const list = el('ul', 'services');
    office.services.forEach((service) => list.append(serviceItem(office, service)));
    section.append(list);
  } else {
    section.append(el('p', 'empty', 'No services yet. Add the first one for this office.'));
  }
  const split = el('div', 'split'); split.append(serviceOfficeTabs(offices, office), section);
  return [
    pageHead('Services', 'Edit the hours, location and services of each office. Changes show on the kiosk and in AGILA’s answers.'),
    serviceSectionTabs(),
    split,
  ];
}

function serviceOfficeTabs(offices, selectedOffice) {
  const tabs = el('div', 'card office-list');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Services by office');
  tabs.setAttribute('aria-orientation', 'vertical');
  offices.forEach((office, index) => {
    const tab = el('button', 'office-tab', office.name);
    tab.append(isOfficeOpenNow(office) ? status('ok', 'Open') : status('off', 'Closed'));
    tab.type = 'button';
    tab.id = `service-tab-${office.id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `service-panel-${office.id}`);
    const selected = office.id === selectedOffice.id;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.addEventListener('click', () => selectServiceOffice(offices, office));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = offices[(index + step + offices.length) % offices.length];
      selectServiceOffice(offices, next);
    });
    tabs.append(tab);
  });
  return tabs;
}

function selectServiceOffice(offices, office) {
  serviceOfficeId = office.id;
  mount(...servicesPage(offices));
  document.getElementById(`service-tab-${office.id}`)?.focus();
}

function bullets(items) {
  const list = el('ul', 'bullets');
  items.forEach((item) => list.append(el('li', undefined, item)));
  return list;
}

function serviceItem(office, service) {
  const li = el('li', 'item'); const head = el('div', 'item__head');
  const actions = el('div', 'row__actions');
  actions.append(editButton(service.title, () => editService(office, service)), deleteButton(service.title, async () => {
    if (!await confirmDialog({
      title: 'Delete this service?',
      text: `"${service.title}" and its requirements will be removed from ${office.name} on the kiosk. This cannot be undone.`,
      okLabel: 'Delete service',
    })) return;
    try {
      await api('DELETE', `/services/${service.id}`);
      toast('Service deleted.');
      show('services');
    } catch (error) {
      toast(error.message, 'error');
    }
  }));
  head.append(el('h3', undefined, service.title), actions);
  li.append(head);
  if (service.description) li.append(el('p', 'muted', service.description));
  if (service.requirements.length) li.append(bullets(service.requirements));
  const meta = el('div', 'item__meta');
  if (service.processing_time) meta.append(el('span', undefined, `Processing: ${service.processing_time}`));
  if (service.fee_note) meta.append(el('span', undefined, `Fee: ${service.fee_note}`));
  if (meta.childElementCount) li.append(meta);
  return li;
}

async function editService(office, service) {
  const saved = await formDialog({
    title: service ? 'Edit service' : `Add service to ${office.name}`,
    okLabel: service ? 'Save changes' : 'Add service',
    fields: [
      { name: 'title', label: 'Service name', maxlength: 160, value: service?.title, autocomplete: 'off' },
      { name: 'description', label: 'Description (optional)', type: 'textarea', maxlength: 4000, value: service?.description },
      { name: 'requirements', label: 'Requirements (optional)', type: 'textarea', maxlength: 25000, value: service?.requirements.join('\n'), hint: 'Put each requirement on a separate line.' },
      { name: 'processing_time', label: 'Processing time (optional)', maxlength: 80, value: service?.processing_time, autocomplete: 'off' },
      { name: 'fee_note', label: 'Fee (optional)', maxlength: 120, value: service?.fee_note, autocomplete: 'off' },
    ],
    validate: (values) => (
      values.title.trim() ? null : { field: 'title', message: 'Enter a service name.' }
    ),
    submit: (values) => {
      const body = {
        title: values.title,
        description: values.description || null,
        requirements: values.requirements.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        processing_time: values.processing_time || null,
        fee_note: values.fee_note || null,
      };
      return service
        ? api('PUT', `/services/${service.id}`, body)
        : api('POST', `/services/offices/${office.id}/services`, body);
    },
  });
  if (saved) { toast(service ? 'Service saved.' : 'Service added.'); show('services'); }
}

// ---- Office hours & location ----
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({ value: i + 1, label }));
function clock(hour) {
  const minutes = Math.round((hour % 1) * 60);
  const whole = Math.floor(hour) % 24;
  return `${whole % 12 || 12}:${String(minutes).padStart(2, '0')} ${whole < 12 ? 'AM' : 'PM'}`;
}
const hourOptions = (hours) => hours.map((hour) => ({ value: hour, label: clock(hour) }));

async function editOfficeHours(office) {
  const halfHours = Array.from({ length: 48 }, (_, i) => (i + 1) / 2);
  const closing = [...new Set([...halfHours, office.close_hour])].sort((a, b) => a - b);
  const saved = await formDialog({
    title: `Hours and location of ${office.name}`,
    okLabel: 'Save changes',
    fields: [
      { name: 'open_days', label: 'Open days', type: 'checkgroup', options: DAYS, value: office.open_days },
      { name: 'open_hour', label: 'Opens', type: 'select', options: hourOptions(Array.from({ length: 24 }, (_, i) => i)), value: office.open_hour, hint: 'Opening times are whole hours.' },
      { name: 'close_hour', label: 'Closes', type: 'select', options: hourOptions(closing), value: office.close_hour },
      { name: 'hours_note', label: 'Note about the hours (optional)', maxlength: 60, value: office.hours_note, hint: `Shown after the hours, such as "No noon break". The kiosk shows now: ${office.hours_label}`, autocomplete: 'off' },
      { name: 'building_id', label: 'Building (optional)', type: 'select', options: buildingOptions('No building selected'), value: office.building_id ?? '', hint: 'The kiosk uses this to show the office on the map.' },
      { name: 'room_or_floor', label: 'Room, floor or window', maxlength: 120, value: office.room_or_floor, autocomplete: 'off' },
    ],
    validate: (values) => {
      if (!values.open_days.length) return { field: 'open_days', message: 'Choose at least one day.' };
      if (Number(values.close_hour) <= Number(values.open_hour)) return { field: 'close_hour', message: 'The closing time must be after the opening time.' };
      if (!values.room_or_floor.trim()) return { field: 'room_or_floor', message: 'Enter a room, floor or window.' };
    },
    submit: (values) => api('PUT', `/services/offices/${office.id}`, {
      ...values,
      open_hour: Number(values.open_hour),
      close_hour: Number(values.close_hour),
      hours_note: values.hours_note || null,
      building_id: values.building_id ? Number(values.building_id) : null,
    }),
  });
  if (saved) { toast('Hours and location saved.'); show('services'); }
}

// ---- Clearance guide ----
async function viewGuides() {
  const [guides, offices] = await Promise.all([api('GET', '/services/guides'), api('GET', '/services')]);
  const nodes = [
    pageHead('Services', 'The step-by-step guide students see on the kiosk and in AGILA’s answers.'),
    serviceSectionTabs(),
  ];
  if (!guides.length) {
    const card = el('section', 'card'); card.append(emptyState('No guide is available to edit yet.')); nodes.push(card);
  }
  for (const guide of guides) {
    const section = el('section', 'card'); const head = el('div', 'card__head');
    const edit = withIcon('pencil', 'Edit title & summary');
    edit.addEventListener('click', () => editGuide(guide));
    const add = withIcon('plus', 'Add step', 'btn btn--solid');
    add.addEventListener('click', () => editGuideStep(guide, offices));
    const buttons = el('div', 'card__tools');
    buttons.append(edit, add);
    head.append(el('h2', undefined, guide.question_title), buttons);
    const steps = el('ol', 'steps');
    guide.steps.forEach((step, index) => steps.append(guideStep(guide, offices, step, index)));
    section.append(
      head,
      el('p', 'prose', guide.summary),
      el('p', 'muted small', 'If you add or remove a step, check that the summary still gives the right number of stops.'),
      steps,
    );
    nodes.push(section);
  }
  return nodes;
}

const saveGuide = (guide, changes) => api('PUT', `/services/guides/${guide.id}`, {
  question_title: guide.question_title, summary: guide.summary, steps: guide.steps, ...changes,
});

function guideStep(guide, offices, step, index) {
  const li = el('li', 'item step'); const head = el('div', 'item__head');
  const label = `step ${index + 1}, ${step.title}`;
  const actions = el('div', 'row__actions');
  actions.append(editButton(label, () => editGuideStep(guide, offices, index)));
  if (guide.steps.length > 1) {                  // a guide needs at least one step
    actions.append(deleteButton(label, async () => {
      if (!await confirmDialog({
        title: 'Delete this step?',
        text: `Step ${index + 1}, "${step.title}", will be removed from the guide and the later steps move up. This cannot be undone.`,
        okLabel: 'Delete step',
      })) return;
      try {
        await saveGuide(guide, { steps: guide.steps.filter((_, i) => i !== index) });
        toast('Step deleted.');
        show('services');
      } catch (error) {
        toast(error.message, 'error');
      }
    }));
  }
  const number = el('span', 'step__number', String(index + 1)); number.setAttribute('aria-hidden', 'true');
  head.append(el('h3', undefined, step.title), actions);
  const meta = el('div', 'row__meta');
  meta.append(metaItem('building-2', offices.find((o) => o.slug === step.office_slug)?.name ?? step.office_slug));
  const body = el('div', 'step__body'); body.append(head, meta, el('p', 'prose', step.action));
  if (step.bring.length) body.append(bullets(step.bring));
  li.append(number, body);
  return li;
}

async function editGuide(guide) {
  const saved = await formDialog({
    title: 'Edit guide title and summary',
    okLabel: 'Save changes',
    fields: [
      { name: 'question_title', label: 'Title', maxlength: 200, value: guide.question_title, autocomplete: 'off' },
      { name: 'summary', label: 'Summary', type: 'textarea', maxlength: 1000, value: guide.summary },
    ],
    validate: (values) => {
      if (!values.question_title.trim()) return { field: 'question_title', message: 'Enter a title.' };
      if (!values.summary.trim()) return { field: 'summary', message: 'Enter a summary.' };
    },
    submit: (values) => saveGuide(guide, values),
  });
  if (saved) { toast('Guide saved.'); show('services'); }
}

async function editGuideStep(guide, offices, index) {
  const step = guide.steps[index];
  const others = guide.steps.filter((_, i) => i !== index);
  const saved = await formDialog({
    title: step ? `Edit step ${index + 1}` : 'Add step',
    okLabel: step ? 'Save changes' : 'Add step',
    fields: [
      { name: 'position', label: 'Position in the guide', type: 'select', options: Array.from({ length: others.length + 1 }, (_, i) => ({ value: i, label: `Step ${i + 1}` })), value: step ? index : others.length },
      { name: 'office_slug', label: 'Office', type: 'select', options: [...(step ? [] : [{ value: '', label: 'Choose an office' }]), ...offices.map((o) => ({ value: o.slug, label: o.name }))], value: step?.office_slug ?? '' },
      { name: 'title', label: 'Title', maxlength: 160, value: step?.title, autocomplete: 'off' },
      { name: 'action', label: 'What to do', type: 'textarea', maxlength: 600, value: step?.action },
      { name: 'bring', label: 'What to bring (optional)', type: 'textarea', maxlength: 3000, value: step?.bring.join('\n'), hint: 'Put each item on a separate line.' },
    ],
    validate: (values) => {
      if (!values.office_slug) return { field: 'office_slug', message: 'Choose an office.' };
      if (!values.title.trim()) return { field: 'title', message: 'Enter a title.' };
      if (!values.action.trim()) return { field: 'action', message: 'Enter what to do at this step.' };
    },
    submit: ({ position, bring, ...values }) => {
      const steps = [...others];
      steps.splice(Number(position), 0, { ...values, bring: bring.split(/\r?\n/).map((item) => item.trim()).filter(Boolean) });
      return saveGuide(guide, { steps });
    },
  });
  if (saved) { toast(step ? 'Step saved.' : 'Step added.'); show('services'); }
}

// ---- Accounts and change log (main admin) ----
let accountSection = 'accounts';
let logUsername = '';
const accountSectionTabs = () => segments('Accounts', [['accounts', 'Accounts'], ['log', 'Change log']], accountSection, (section) => {
  accountSection = section; show('accounts');
});
const passwordProblem = (field, value) => (value.length < 8 ? { field, message: 'Use at least 8 characters.' } : null);

async function viewAccounts() {
  return accountSection === 'log' ? viewLog() : viewAccountList();
}

async function viewAccountList() {
  const accounts = await api('GET', '/accounts');
  const add = withIcon('plus', 'Add account', 'btn btn--solid');
  add.addEventListener('click', () => editAccount());
  return [
    pageHead('Accounts', 'Give each person their own account, so the change log shows who made each edit. Turning an account off signs it out at once.', add),
    accountSectionTabs(),
    tableCard({ title: 'Accounts', columns: ['Name', 'Username', 'Role', 'Status'], items: accounts, row: accountCells }),
  ];
}

function accountCells(account) {
  const actions = el('div', 'row__actions');
  const own = account.username === me.username;
  if (account.id && !own) {
    const reset = withIcon('key-round', 'Reset password', 'btn btn--small', 16);
    reset.setAttribute('aria-label', `Reset the password of ${account.display_name}`);
    reset.addEventListener('click', () => resetAccountPassword(account));
    const power = el('button', 'btn btn--small', account.is_active ? 'Turn off' : 'Turn on'); power.type = 'button';
    power.setAttribute('aria-label', `${power.textContent} the account of ${account.display_name}`);
    power.addEventListener('click', () => switchAccount(account));
    actions.append(editButton(account.display_name, () => editAccount(account)), reset, power);
  }
  if (!account.id) {
    const email = withIcon('pencil', 'Recovery email', 'btn btn--small', 16);
    email.setAttribute('aria-label', 'Change the recovery email of the admin account');
    email.addEventListener('click', editRecoveryEmail);
    actions.append(email);
  }
  const note = [own && 'You', !account.id && 'Built in, cannot be turned off'].filter(Boolean).join(' · ');
  return [
    named('user-cog', account.display_name, note), account.username, roleName(account.role),
    account.is_active ? status('ok', 'Can sign in') : status('off', 'Turned off'), actions,
  ];
}

async function editAccount(account) {
  const saved = await formDialog({
    title: account ? `Edit ${account.username}` : 'Add account',
    okLabel: account ? 'Save changes' : 'Add account',
    fields: [
      { name: 'display_name', label: 'Full name', maxlength: 120, value: account?.display_name, autocomplete: 'off' },
      ...(account ? [] : [{ name: 'username', label: 'Username', maxlength: 32, autocomplete: 'off', hint: 'For signing in, such as "maria.santos". It cannot be changed later.' }]),
      {
        name: 'role', label: 'Role', type: 'select', value: account?.role ?? 'staff',
        options: [{ value: 'staff', label: 'Staff' }, { value: 'main_admin', label: 'Main admin' }],
        hint: 'Staff edit events, offices, services and staff lists. A main admin can also edit rooms and buildings, manage accounts and see the change log.',
      },
      ...(account ? [] : [{ name: 'password', label: 'First password', maxlength: 128, autocomplete: 'off', hint: 'At least 8 characters. Give it to them privately and ask them to change it with the Password button.' }]),
    ],
    validate: (v) => {
      if (!v.display_name.trim()) return { field: 'display_name', message: 'Enter the person’s name.' };
      if (account) return null;
      if (!/^[a-z0-9._-]{3,32}$/i.test(v.username.trim())) return { field: 'username', message: 'Use 3 to 32 letters, numbers, dots, dashes or underscores.' };
      return passwordProblem('password', v.password);
    },
    submit: (v) => (account ? api('PATCH', `/accounts/${account.id}`, v) : api('POST', '/accounts', v)),
  });
  if (saved) { toast(account ? 'Account saved.' : 'Account added.'); show('accounts'); }
}

async function resetAccountPassword(account) {
  const saved = await formDialog({
    title: `Reset password for ${account.display_name}`, okLabel: 'Reset password',
    fields: [{ name: 'password', label: 'New password', maxlength: 128, autocomplete: 'off', hint: 'At least 8 characters. They are signed out everywhere and must use this password.' }],
    validate: (v) => passwordProblem('password', v.password),
    submit: (v) => api('POST', `/accounts/${account.id}/password`, v),
  });
  if (saved) toast('Password reset.');
}

async function switchAccount(account) {
  if (account.is_active && !await confirmDialog({
    title: 'Turn off this account?',
    text: `${account.display_name} is signed out at once and cannot sign in until you turn the account on again. Their past edits stay in the change log.`,
    okLabel: 'Turn off account',
  })) return;
  try {
    await api('PATCH', `/accounts/${account.id}`, { is_active: !account.is_active });
    toast(account.is_active ? 'Account turned off.' : 'Account turned on.');
    show('accounts');
  } catch (error) { toast(error.message, 'error'); }
}

async function editRecoveryEmail() {
  let current;
  try { current = await api('GET', '/recovery-email'); }
  catch (error) { toast(error.message, 'error'); return; }
  const saved = await formDialog({
    title: 'Change recovery email', okLabel: 'Save email',
    fields: [
      { name: 'current', label: 'Current recovery email', value: current.email || 'Not set', readonly: true },
      {
        name: 'email', label: 'New recovery email', type: 'email', maxlength: 254, autocomplete: 'off',
        hint: `Password reset codes for the "admin" account go here. Use an office email.${current.mail_ready ? '' : ' Codes cannot be sent yet, because the mail server is not set up in .env.'}`,
      },
      { name: 'current_password', label: 'Your password', type: 'password', maxlength: 200, autocomplete: 'current-password', hint: `The password of the account you are using now (${me.username}).` },
    ],
    validate: (v) => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return { field: 'email', message: 'Enter a valid email address.' };
      if (!v.current_password) return { field: 'current_password', message: 'Enter your password.' };
    },
    submit: (v) => api('PUT', '/recovery-email', { email: v.email, current_password: v.current_password }),
  });
  if (saved) toast('Recovery email saved.');
}

const LOG_PAGE = 100;                          // the server sends this many entries at a time
async function viewLog(entries = []) {
  const query = new URLSearchParams();
  if (logUsername) query.set('username', logUsername);
  if (entries.length) query.set('before', entries.at(-1).id);
  const [accounts, page] = await Promise.all([api('GET', '/accounts'), api('GET', `/log?${query}`)]);
  const all = [...entries, ...page];

  const filter = el('div', 't-input control control--filter');
  const select = el('select'); select.id = 'log-filter'; select.setAttribute('aria-label', 'Show changes by');
  for (const [value, text] of [['', 'Everyone'], ...accounts.map((a) => [a.username, a.id ? `${a.display_name} (${a.username})` : a.display_name])]) {
    const option = el('option', undefined, text); option.value = value; select.append(option);
  }
  select.value = logUsername;
  select.addEventListener('change', () => { logUsername = select.value; show('accounts'); });
  filter.append(select);

  const nodes = [
    pageHead('Change log', 'Who changed what, newest first. Open an entry to see the text before and after.'),
    accountSectionTabs(),
    tableCard({ title: 'Changes', columns: ['Change', 'By', 'When', 'Details'], items: all, row: logCells, side: [filter], empty: 'No changes recorded yet.' }),
  ];
  if (!all.length) nodes[2].querySelector('.card__tools').replaceChildren(filter);
  if (page.length === LOG_PAGE) {
    const more = withIcon('chevron-down', 'Show older changes'); more.id = 'log-more';
    more.addEventListener('click', async () => {
      more.disabled = true;
      const run = showRun;                     // another tab may be opened meanwhile
      try { const next = await viewLog(all); if (run === showRun) mount(...next); }
      catch (error) { more.disabled = false; toast(error.message, 'error'); }
    });
    nodes.push(more);
  }
  return nodes;
}

const LOG_ICONS = { Added: 'plus', Edited: 'pencil', Deleted: 'trash-2' };
function logCells(entry) {
  const at = asDate(entry.created_at);
  let details = '';
  if (entry.changes.length) {
    details = el('details', 'changes');
    const summary = el('summary', undefined, entry.changes.map((c) => c.field).join(', '));
    const list = el('dl');
    for (const change of entry.changes) {
      const group = el('div'); group.append(el('dt', undefined, change.field));
      for (const [word, text] of [['Before: ', change.from], ['After: ', change.to]]) {
        // An added item has no "before" and a deleted one no "after".
        if (!text && entry.action !== 'Edited') continue;
        const dd = el('dd'); dd.append(el('span', undefined, word), text || '(empty)'); group.append(dd);
      }
      list.append(group);
    }
    details.append(summary, list);
  }
  return [
    named(LOG_ICONS[entry.action] ?? 'key-round', entry.item_name, LOG_ICONS[entry.action] ? `${entry.action} ${entry.item_type}` : entry.action),
    lines(entry.display_name, entry.username), lines(fmtDate.format(at), fmtTime.format(at)), details, '',
  ];
}

$('#own-password').addEventListener('click', async () => {
  const saved = await formDialog({
    title: 'Change my password', okLabel: 'Change password',
    fields: [
      { name: 'current_password', label: 'Current password', type: 'password', maxlength: 200, autocomplete: 'current-password' },
      { name: 'new_password', label: 'New password', type: 'password', maxlength: 128, autocomplete: 'new-password', hint: 'At least 8 characters. Other devices signed in with this account are signed out.' },
      { name: 'confirm', label: 'Confirm new password', type: 'password', maxlength: 128, autocomplete: 'new-password' },
    ],
    validate: (v) => {
      if (!v.current_password) return { field: 'current_password', message: 'Enter your current password.' };
      if (v.confirm !== v.new_password) return { field: 'confirm', message: 'The passwords do not match.' };
      return passwordProblem('new_password', v.new_password);
    },
    submit: (v) => api('POST', '/me/password', { current_password: v.current_password, new_password: v.new_password }),
  });
  if (saved) toast('Password changed.');
});

// --- campus clock ----------------------------------------------------------------------------
const clockFormat = new Intl.DateTimeFormat('en-PH', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const tick = () => { $('#clock-time').textContent = clockFormat.format(new Date()); };
tick(); setInterval(tick, 15000);

// --- tabs (arrow keys move between tabs) -----------------------------------------------------
const tabs = [...document.querySelectorAll('.tab')];
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => show(tab.dataset.view));
  tab.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    let at = i;
    do at = (at + step + tabs.length) % tabs.length; while (tabs[at].hidden);
    const next = tabs[at];
    next.focus(); show(next.dataset.view);
  });
});

// --- sign in / out ---------------------------------------------------------------------------
const loginBox = $('#login'); const shell = $('#shell');
const loginMascot = $('#login-mascot');
const authForms = {
  login: $('#login-form'),
  forgot: $('#forgot-form'),
  reset: $('#reset-form'),
};
const loginGuard = mascot('admin_login', 'login');
const loginOffMascot = mascot('admin_off', 'login');
loginOffMascot.hidden = true;
loginMascot.append(loginGuard, loginOffMascot);
function setLoginOff(off) {
  $('#login-off').hidden = !off;
  loginGuard.hidden = off;
  loginOffMascot.hidden = !off;
}
function showAuthForm(name) {
  shell.hidden = true;
  loginBox.hidden = false;
  for (const [key, form] of Object.entries(authForms)) form.hidden = key !== name;
}
function showLogin(off = false) {
  showAuthForm('login');
  setLoginOff(off);
  $('#login-password').value = '';
  clearFeedback($('#login-status'));
  ($('#login-username').value ? $('#login-password') : $('#login-username')).focus();
}
function showExpired() {
  dialogParked = dialogParked || dialog.open;
  if (dialog.open) dialog.close();
  showLogin();
  if (dialogParked) {
    setFeedback($('#login-status'), 'Your sign-in expired. Sign in again and your form will reopen.', 'info');
  }
}
function showForgot() {
  clearFeedback($('#forgot-status'));
  showAuthForm('forgot');
  $('#forgot-email').focus();
}
function showReset(email) {
  showAuthForm('reset');
  $('#reset-email').value = email;
  $('#reset-code').focus();
}
async function showApp(admin) {
  if (me && me.username !== admin.username) {  // someone else signed in on this page: start clean
    current = 'overview'; view.replaceChildren(); logUsername = '';
    if (dialogParked) { dialogParked = false; dialogDone?.(null); dialogDone = null; dialogSubmit = null; }
  }
  me = admin;
  $('#who').textContent = me.display_name === roleName(me.role) ? me.display_name : `${me.display_name} · ${roleName(me.role)}`;
  $('#tab-accounts').hidden = !isMain();
  if (!isMain() && current === 'accounts') current = 'overview';
  loginBox.hidden = true; shell.hidden = false;
  show(current);
  if (dialogParked) { dialogParked = false; openDialog(); }
}
$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const wrap = $('#login-password-wrap');
  const username = $('#login-username').value.trim();
  const password = $('#login-password').value;
  if (!username) { showFieldError($('#login-username-wrap'), 'Enter your username.'); return; }
  if (!password) { showFieldError(wrap, 'Enter the password.'); return; }
  const button = $('#login-submit'); button.disabled = true;
  try { showApp(await api('POST', '/login', { username, password })); }
  catch (error) {
    if (error.status === 503) setLoginOff(true);
    showFieldError(wrap, error.message);
  } finally { button.disabled = false; }
});
$('#show-forgot').addEventListener('click', showForgot);
$('#back-to-login').addEventListener('click', () => showLogin());
$('#reset-back-to-forgot').addEventListener('click', showForgot);
$('#reset-back-to-login').addEventListener('click', () => showLogin());
$('#forgot-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = $('#forgot-email');
  const wrap = $('#forgot-email-wrap');
  if (!input.value.trim() || !input.checkValidity()) {
    showFieldError(wrap, 'Enter a valid recovery email address.');
    return;
  }
  const button = $('#forgot-submit');
  button.disabled = true;
  $('#forgot-status').hidden = true;
  try {
    const result = await api('POST', '/forgot-password', { email: input.value.trim() });
    setFeedback($('#reset-status'), `${result.message} Enter the code if you receive one.`, 'info');
    showReset(input.value.trim());
  } catch (error) {
    setFeedback($('#forgot-status'), error.message, 'error');
  } finally { button.disabled = false; }
});
$('#reset-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = $('#reset-email').value;
  const code = $('#reset-code').value.trim();
  const password = $('#new-password').value;
  const confirmation = $('#confirm-password').value;
  if (!/^[0-9]{6}$/.test(code)) {
    showFieldError($('#reset-code-wrap'), 'Enter the 6-digit code from your email.');
    return;
  }
  if (password.length < 8) {
    showFieldError($('#new-password-wrap'), 'Use at least 8 characters.');
    return;
  }
  if (password !== confirmation) {
    showFieldError($('#confirm-password-wrap'), 'The passwords do not match.');
    return;
  }
  const button = $('#reset-submit');
  button.disabled = true;
  clearFeedback($('#reset-status'));
  try {
    await api('POST', '/reset-password', {
      email,
      code,
      new_password: password,
      confirm_password: confirmation,
    });
    showLogin();
    setFeedback($('#login-status'), 'Password reset. Sign in as "admin" with your new password.', 'success');
  } catch (error) {
    setFeedback($('#reset-status'), error.message, 'error');
  } finally { button.disabled = false; }
});
$('#logout').addEventListener('click', async () => {
  try { await api('POST', '/logout'); showLogin(); }
  catch (error) { toast(error.message, 'error'); }
});

/** Every new visit asks for the password. Only a page refresh keeps the sign-in. */
async function start(keepSignIn) {
  try {
    if (!keepSignIn) await api('POST', '/logout');
    showApp(await api('GET', '/me'));
  } catch (error) { if (error.status !== 401) showLogin(error.status === 503); }
}
start(performance.getEntriesByType('navigation')[0]?.type === 'reload');
// The Back button can bring this page back as it was left, without running the line above.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) { showExpired(); start(false); }
});
