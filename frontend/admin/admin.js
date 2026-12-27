/**
 * Admin page. Talks only to /api/admin/* (cookie login, same origin).
 * Staff can: add / edit / hide / delete events; add / edit / delete rooms and MOVE a room or office
 * to another building; rename a building and edit its description; add / edit / delete services;
 * edit office hours and locations; edit the clearance guide.
 * All text from the server goes in with textContent, never as HTML.
 */
import { icon, hydrateIcons } from '../js/icons.js';

const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;
const cssMs = (name, fallback) => parseFloat(getComputedStyle(root).getPropertyValue(name)) || fallback;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Follow the computer's light / dark setting (the admin has no theme button).
const dark = matchMedia('(prefers-color-scheme: dark)');
const syncTheme = () => { root.dataset.theme = dark.matches ? 'dark' : 'light'; };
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
function withIcon(name, label, className = 'btn', size = 24) {
  const b = el('button', className);
  b.type = 'button';
  const span = el('span'); span.style.display = 'contents'; span.innerHTML = icon(name, { size });
  b.append(span, document.createTextNode(label));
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
function when(e) {
  const s = asDate(e.starts_at);
  let text = `${fmtDate.format(s)}, ${fmtTime.format(s)}`;
  if (e.ends_at) {
    const end = asDate(e.ends_at);
    text += end.toDateString() === s.toDateString() ? ` to ${fmtTime.format(end)}` : ` to ${fmtDate.format(end)}, ${fmtTime.format(end)}`;
  }
  return text;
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
let current = 'events';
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
function titleBar(title, ...side) {
  const bar = el('div', 'toolbar'); bar.append(el('h2', undefined, title));
  const right = el('div', 'toolbar__side'); right.append(...side); bar.append(right); return bar;
}
function mount(...nodes) { view.replaceChildren(...nodes); }

async function show(name) {
  if (name !== 'rooms') directoryStaffOfficeId = null;
  current = name;
  document.querySelectorAll('.tab').forEach((t) => {
    const on = t.dataset.view === name;
    t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
  });
  view.setAttribute('aria-labelledby', `tab-${name}`);
  mount(el('p', 'muted', 'Loading…'));
  try {
    await loadBuildings();
    if (current !== name) return;
    await ({ events: viewEvents, rooms: viewRooms, buildings: viewBuildings, services: viewServices })[name]();
  } catch (error) {
    if (error.status !== 401) mount(errorBox(error.message || 'Could not load.', () => show(name)));
  }
}

// ---- Events ----
async function viewEvents() {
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
  const upcoming = events.filter((e) => !isPast(e)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = events.filter(isPast);

  const canAddGoogleEvent = isConnectedFeed && feed.source === 'google_calendar';
  const add = isConnectedFeed && !canAddGoogleEvent ? null : withIcon('plus', 'Add event', 'btn btn--solid');
  add?.addEventListener('click', () => editEvent(undefined, canAddGoogleEvent));
  const nodes = [titleBar('Events', ...(add ? [add] : []))];
  if (isConnectedFeed) {
    const note = feed.source === 'google_calendar'
      ? 'Google Calendar events can be added here; timed events can also be edited. All-day event details must be edited in Google Calendar. Deletion is permanent.'
      : 'Events from the connected calendar are read-only here.';
    nodes.push(el(
      'p',
      'muted',
      `Showing the kiosk’s active feed. ${note}`,
    ));
  }

  if (!upcoming.length) {
    nodes.push(emptyState(isConnectedFeed
      ? 'No upcoming events in the connected calendar.'
      : 'No upcoming events. Add one and it shows on the kiosk right away.'));
  } else nodes.push(rowsOf(upcoming, eventRow));

  if (past.length) {
    const acc = el('div', 't-acc'); acc.dataset.open = 'false';
    const head = el('button', 't-acc-head'); head.type = 'button'; head.setAttribute('aria-expanded', 'false');
    const h = el('h3', undefined, `Past events (${past.length})`);
    const chev = el('span', 't-acc-chevron'); chev.innerHTML = icon('chevron-down', { size: 24 });
    head.append(h, chev);
    const panel = el('div', 't-acc-panel'); const inner = el('div', 't-acc-panel-inner');
    inner.append(rowsOf(past, eventRow)); panel.append(inner);
    panel.inert = true;
    head.addEventListener('click', () => {
      const open = acc.dataset.open !== 'true';
      acc.dataset.open = String(open); head.setAttribute('aria-expanded', String(open)); panel.inert = !open;
    });
    acc.append(head, panel);
    acc.style.marginTop = 'var(--s8)';
    nodes.push(acc);
  }
  mount(...nodes);
}
const rowsOf = (items, make) => { const ul = el('ul', 'rows'); items.forEach((i) => ul.append(make(i))); return ul; };
function emptyState(message) {
  const state = el('div', 'empty');
  state.append(mascot('admin_empty', 'empty'), el('p', undefined, message));
  return state;
}

function eventRow(e) {
  const li = el('li', 'row');
  const info = el('div');
  const googleEvent = e.source === 'google_calendar';
  const readOnly = e.source === 'ical';
  info.append(el('p', 'row__title', e.title));
  const meta = el('div', 'row__meta');
  meta.append(metaItem('calendar', when(e)));
  meta.append(metaItem('calendar', e.category === 'announcement' ? 'Announcement' : 'Event'));
  meta.append(metaItem('users', e.organizer));
  meta.append(metaItem('circle-check', e.status === 'confirmed' ? 'Confirmed' : 'Tentative'));
  const place = [e.building_name, e.location_text].filter(Boolean).join(', ');
  if (place) meta.append(metaItem('map-pin', place));
  if (!e.is_published) meta.append(metaItem('eye-off', 'Hidden from the kiosk'));
  info.append(meta);
  if (readOnly) {
    li.append(info);
    return li;
  }
  const actions = el('div', 'row__actions');
  if (!googleEvent || !e.all_day) {
    const edit = withIcon('pencil', 'Edit'); edit.setAttribute('aria-label', `Edit ${e.title}`);
    edit.addEventListener('click', () => editEvent(e));
    actions.append(edit);
  }
  const del = withIcon('trash-2', 'Delete'); del.setAttribute('aria-label', `Delete ${e.title}`);
  del.addEventListener('click', async () => {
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
      show('events');
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  actions.append(del);
  li.append(info, actions);
  return li;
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
    show('events');
  }
}

// ---- Rooms & offices ----
let roomFilter = '';
let directorySection = 'rooms';
let directoryStaffOfficeId = null;

function roomBuildingFilter(label) {
  const filter = el('div', 't-input control');
  filter.style.minWidth = '240px';
  const select = el('select');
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
  if (directoryStaffOfficeId) {
    await viewDirectoryStaff();
  } else {
    await viewKioskDirectory();
  }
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
  const sectionTabs = directorySectionTabs();
  const heading = isRoomSection ? `Rooms (${items.length})` : `Offices (${items.length})`;
  const itemRows = isRoomSection
    ? items.length
      ? rowsOf(items, directoryRoomRow)
      : el('p', 'empty', 'No kiosk rooms listed for this building.')
    : items.length
      ? rowsOf(items, directoryOfficeRow)
      : el('p', 'empty', 'No kiosk offices listed for this building.');

  const nodes = [
    titleBar('Kiosk directory', filter, add),
    sectionTabs,
    el('p', 'muted', 'These rooms, offices, floors, and staff appear in the kiosk building panel.'),
    el('h3', 'section-title', heading),
    itemRows,
  ];
  mount(...nodes);
}

function directorySectionTabs() {
  const tabs = el('div', 'subtabs');
  for (const [section, label] of [['rooms', 'Rooms'], ['offices', 'Offices']]) {
    const tab = el('button', 'subtab', label);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(directorySection === section));
    tab.addEventListener('click', () => {
      directorySection = section;
      directoryStaffOfficeId = null;
      show('rooms');
    });
    tabs.append(tab);
  }
  return tabs;
}

function directoryRoomRow(room) {
  const li = el('li', 'row');
  const info = el('div');
  info.append(el('p', 'row__title', room.name));
  const meta = el('div', 'row__meta');
  meta.append(metaItem('building-2', room.building_name));
  if (room.floor) meta.append(metaItem('door-open', room.floor));
  if (room.faculty.length) meta.append(metaItem('users', room.faculty.join(', ')));
  info.append(meta);

  const actions = el('div', 'row__actions');
  const edit = withIcon('pencil', 'Edit');
  edit.setAttribute('aria-label', `Edit ${room.name}`);
  edit.addEventListener('click', () => editDirectoryRoom(room));
  const del = withIcon('trash-2', 'Delete');
  del.setAttribute('aria-label', `Delete ${room.name}`);
  del.addEventListener('click', async () => {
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
  });
  actions.append(edit, del);
  li.append(info, actions);
  return li;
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

function directoryOfficeRow(office) {
  const li = el('li', 'row');
  const info = el('div');
  info.append(el('p', 'row__title', office.name));
  const meta = el('div', 'row__meta');
  meta.append(metaItem('building-2', office.building_name));
  if (office.floor) meta.append(metaItem('door-open', office.floor));
  meta.append(metaItem('users', `${office.staff.length} ${office.staff.length === 1 ? 'staff member' : 'staff members'}`));
  info.append(meta);

  const actions = el('div', 'row__actions');
  const staff = withIcon('users', 'Staff');
  staff.setAttribute('aria-label', `Manage staff for ${office.name}`);
  staff.addEventListener('click', () => {
    directoryStaffOfficeId = office.id;
    show('rooms');
  });
  const edit = withIcon('pencil', 'Edit');
  edit.setAttribute('aria-label', `Edit ${office.name}`);
  edit.addEventListener('click', () => editDirectoryOffice(office));
  const del = withIcon('trash-2', 'Delete');
  del.setAttribute('aria-label', `Delete ${office.name}`);
  del.addEventListener('click', async () => {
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
  });
  actions.append(staff, edit, del);
  li.append(info, actions);
  return li;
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
  const back = withIcon('chevron-left', 'Back to kiosk directory');
  back.addEventListener('click', () => {
    directoryStaffOfficeId = null;
    show('rooms');
  });
  const add = withIcon('plus', 'Add staff member', 'btn btn--solid');
  add.addEventListener('click', () => editDirectoryStaff(office));
  const nodes = [
    titleBar(`Staff · ${office.name}`, back, add),
    directorySectionTabs(),
    el('p', 'muted', `These staff members appear in the kiosk listing for ${office.name}.`),
    office.staff.length
      ? rowsOf(office.staff, (member) => directoryStaffRow(office, member))
      : el('p', 'empty', 'No staff listed for this office yet.'),
  ];
  mount(...nodes);
}

function directoryStaffRow(office, member) {
  const li = el('li', 'row');
  const info = el('div');
  info.append(el('p', 'row__title', member.name));
  const details = [member.rank, member.position, member.email].filter(Boolean);
  if (details.length) info.append(el('p', 'row__meta', details.join(' · ')));
  const actions = el('div', 'row__actions');
  const edit = withIcon('pencil', 'Edit');
  edit.setAttribute('aria-label', `Edit ${member.name}`);
  edit.addEventListener('click', () => editDirectoryStaff(office, member));
  const del = withIcon('trash-2', 'Delete');
  del.setAttribute('aria-label', `Delete ${member.name}`);
  del.addEventListener('click', async () => {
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
  });
  actions.append(edit, del);
  li.append(info, actions);
  return li;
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
  const nodes = [titleBar('Buildings')];
  nodes.push(el('p', 'muted', 'Rename a building or change its description. The map keeps working after a rename, because it finds each building by its 3D object, not its name.'));
  nodes.push(rowsOf(buildingsCache, buildingRow));
  nodes[1].style.marginBottom = 'var(--s4)';
  mount(...nodes);
}
function buildingRow(b) {
  const li = el('li', 'row');
  const info = el('div');
  info.append(el('p', 'row__title', b.name));
  const meta = el('div', 'row__meta');
  meta.append(metaItem('door-open', b.room_count === 1 ? '1 room' : `${b.room_count} rooms`));
  meta.append(metaItem('map-pin', b.spline_object_name ? `3D object: ${b.spline_object_name}` : 'Not linked to the 3D map'));
  info.append(meta);
  const actions = el('div', 'row__actions');
  const edit = withIcon('pencil', 'Edit'); edit.setAttribute('aria-label', `Edit ${b.name}`);
  edit.addEventListener('click', () => editBuilding(b));
  actions.append(edit); li.append(info, actions);
  return li;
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
function serviceSectionTabs() {
  const tabs = el('div', 'subtabs');
  for (const [section, label] of [['offices', 'Offices & services'], ['guide', 'Clearance guide']]) {
    const tab = el('button', 'subtab', label);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(serviceSection === section));
    tab.addEventListener('click', () => { serviceSection = section; show('services'); });
    tabs.append(tab);
  }
  return tabs;
}

async function viewServices() {
  if (serviceSection === 'guide') { await viewGuides(); return; }
  const offices = await api('GET', '/services');
  if (!offices.length) {
    serviceOfficeId = null;
    mount(
      titleBar('Services & requirements'),
      serviceSectionTabs(),
      el('p', 'muted', 'Edit the service information for each office. Enter each requirement on its own line.'),
      emptyState('No offices are available to manage yet.'),
    );
    return;
  }
  const office = offices.find((item) => item.id === serviceOfficeId) ?? offices[0];
  serviceOfficeId = office.id;
  renderServices(offices, office);
}

function renderServices(offices, office) {
  const nodes = [
    titleBar('Services & requirements'),
    serviceSectionTabs(),
    el('p', 'muted', 'Edit the hours, location and services of each office. Changes show on the kiosk and in AGILA’s answers.'),
    serviceOfficeTabs(offices, office),
  ];
  const section = el('section', 'service-office');
  section.id = `service-panel-${office.id}`;
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', `service-tab-${office.id}`);
  section.tabIndex = 0;
  const head = el('div', 'service-office__head');
  head.append(el('h3', undefined, office.name));
  const add = withIcon('plus', 'Add service', 'btn btn--solid');
  add.addEventListener('click', () => editService(office));
  const editHours = withIcon('clock-3', 'Edit hours & location');
  editHours.setAttribute('aria-label', `Edit hours and location of ${office.name}`);
  editHours.addEventListener('click', () => editOfficeHours(office));
  const buttons = el('div', 'toolbar__side');
  buttons.append(editHours, add);
  head.append(buttons);
  section.append(head);
  const officeMeta = el('div', 'row__meta service-office__meta');
  officeMeta.append(
    metaItem('clock-3', office.hours_label),
    metaItem('map-pin', [office.building_name, office.room_or_floor].filter(Boolean).join(', ')),
  );
  section.append(officeMeta);
  if (office.services.length) {
    section.append(rowsOf(office.services, (service) => serviceRow(office, service)));
  } else {
    section.append(el('p', 'service-office__empty', 'No services yet. Add the first one for this office.'));
  }
  nodes.push(section);
  mount(...nodes);
}

function serviceOfficeTabs(offices, selectedOffice) {
  const tabs = el('div', 'subtabs service-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Services by office');
  offices.forEach((office, index) => {
    const tab = el('button', 'subtab', office.name);
    tab.type = 'button';
    tab.id = `service-tab-${office.id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `service-panel-${office.id}`);
    const selected = office.id === selectedOffice.id;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.addEventListener('click', () => selectServiceOffice(offices, office));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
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
  renderServices(offices, office);
  document.getElementById(`service-tab-${office.id}`)?.focus();
}

function serviceRow(office, service) {
  const li = el('li', 'row');
  const info = el('div');
  info.append(el('p', 'row__title', service.title));
  if (service.description) info.append(el('p', 'service-admin__description', service.description));
  if (service.requirements.length) {
    const requirements = el('ul', 'service-admin__requirements');
    service.requirements.forEach((requirement) => requirements.append(el('li', undefined, requirement)));
    info.append(requirements);
  }
  const details = [];
  if (service.processing_time) details.push(el('span', undefined, `Processing: ${service.processing_time}`));
  if (service.fee_note) details.push(el('span', undefined, `Fee: ${service.fee_note}`));
  if (details.length) {
    const meta = el('div', 'row__meta service-admin__meta');
    meta.append(...details);
    info.append(meta);
  }
  const actions = el('div', 'row__actions');
  const edit = withIcon('pencil', 'Edit');
  edit.setAttribute('aria-label', `Edit ${service.title}`);
  edit.addEventListener('click', () => editService(office, service));
  const del = withIcon('trash-2', 'Delete');
  del.setAttribute('aria-label', `Delete ${service.title}`);
  del.addEventListener('click', async () => {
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
  });
  actions.append(edit, del);
  li.append(info, actions);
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
  const nodes = [titleBar('Services & requirements'), serviceSectionTabs()];
  if (!guides.length) nodes.push(emptyState('No guide is available to edit yet.'));
  for (const guide of guides) {
    const section = el('section', 'service-office');
    const head = el('div', 'service-office__head');
    const edit = withIcon('pencil', 'Edit title & summary');
    edit.addEventListener('click', () => editGuide(guide));
    const add = withIcon('plus', 'Add step', 'btn btn--solid');
    add.addEventListener('click', () => editGuideStep(guide, offices));
    const buttons = el('div', 'toolbar__side');
    buttons.append(edit, add);
    head.append(el('h3', undefined, guide.question_title), buttons);
    section.append(
      head,
      el('p', undefined, guide.summary),
      el('p', 'muted service-office__meta', 'If you add or remove a step, check that the summary still gives the right number of stops.'),
      rowsOf(guide.steps.map((step, index) => ({ step, index })), (item) => guideStepRow(guide, offices, item)),
    );
    nodes.push(section);
  }
  mount(...nodes);
}

const saveGuide = (guide, changes) => api('PUT', `/services/guides/${guide.id}`, {
  question_title: guide.question_title, summary: guide.summary, steps: guide.steps, ...changes,
});

function guideStepRow(guide, offices, { step, index }) {
  const li = el('li', 'row');
  const info = el('div');
  info.append(el('p', 'row__title', `${index + 1}. ${step.title}`));
  const meta = el('div', 'row__meta');
  meta.append(metaItem('building-2', offices.find((o) => o.slug === step.office_slug)?.name ?? step.office_slug));
  info.append(meta, el('p', 'service-admin__description', step.action));
  if (step.bring.length) {
    const bring = el('ul', 'service-admin__requirements');
    step.bring.forEach((item) => bring.append(el('li', undefined, item)));
    info.append(bring);
  }
  const actions = el('div', 'row__actions');
  const edit = withIcon('pencil', 'Edit');
  edit.setAttribute('aria-label', `Edit step ${index + 1}, ${step.title}`);
  edit.addEventListener('click', () => editGuideStep(guide, offices, index));
  actions.append(edit);
  if (guide.steps.length > 1) {                  // a guide needs at least one step
    const del = withIcon('trash-2', 'Delete');
    del.setAttribute('aria-label', `Delete step ${index + 1}, ${step.title}`);
    del.addEventListener('click', async () => {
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
    });
    actions.append(del);
  }
  li.append(info, actions);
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

// --- tabs (arrow keys move between tabs) -----------------------------------------------------
const tabs = [...document.querySelectorAll('.tab')];
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => show(tab.dataset.view));
  tab.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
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
  $('#login-password').focus();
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
async function showApp() {
  loginBox.hidden = true; shell.hidden = false;
  show(current);
  if (dialogParked) { dialogParked = false; openDialog(); }
}
$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const wrap = event.target.querySelector('.t-input-wrap');
  const password = $('#login-password').value;
  if (!password) { showFieldError(wrap, 'Enter the password.'); return; }
  const button = $('#login-submit'); button.disabled = true;
  try { await api('POST', '/login', { password }); showApp(); }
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
    setFeedback($('#login-status'), 'Password reset. Sign in with your new password.', 'success');
  } catch (error) {
    setFeedback($('#reset-status'), error.message, 'error');
  } finally { button.disabled = false; }
});
$('#logout').addEventListener('click', async () => {
  try { await api('POST', '/logout'); showLogin(); }
  catch (error) { toast(error.message, 'error'); }
});

(async () => {
  try { await api('GET', '/me'); showApp(); }
  catch (error) { if (error.status !== 401) showLogin(error.status === 503); }
})();
