/**
 * Building panel (shared by the 3D viewer and the accessible building list)
 * ------------------------------------------------------------------------
 * selectBuilding(objectName)  ->  fetch() the building from FastAPI  ->  fill the side panel
 *                             ->  announce it with a 'building-selected' CustomEvent.
 *
 * `objectName` is the 3D object's name in the .glb file. It must equal
 * buildings.spline_object_name in MySQL (the column name is a leftover from the Spline plan;
 * it now simply means "name of the 3D object").
 */

export const API_BASE = '/api'; // same origin when FastAPI serves the frontend.
                                // With Live Server use: 'http://127.0.0.1:8000/api'

const titleEl = document.querySelector('#panel-title');
const descriptionEl = document.querySelector('#panel-description');
const roomsEl = document.querySelector('#panel-rooms');
const buildingListEl = document.querySelector('#building-list');

// Cancels the previous request if the user clicks another building before it finishes,
// so a slow response can never overwrite a newer selection.
let inflight = null;

// --- helpers --------------------------------------------------------------------------
/** Build an element with textContent only: database text is never inserted as HTML. */
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// --- API calls ------------------------------------------------------------------------
/** @returns {Promise<object|null>} the building, or null if the name isn't mapped (404) */
async function fetchBuilding(objectName, signal) {
  const response = await fetch(
    `${API_BASE}/buildings/by-object/${encodeURIComponent(objectName)}`,
    { signal },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`API error ${response.status}`);
  return response.json();
}

// --- rendering ------------------------------------------------------------------------
function renderBuilding(building) {
  titleEl.textContent = building.name;
  descriptionEl.textContent = building.description ?? 'No description yet.';

  const list = el('ul');
  for (const room of building.rooms) {
    const item = el('li', `Room ${room.room_number} — ${room.purpose ?? 'purpose not listed'}`);
    if (room.faculty.length > 0) {
      const people = el('ul');
      for (const person of room.faculty) {
        const schedule = person.schedule ? ` (${person.schedule})` : '';
        people.append(el('li', `${person.name}, ${person.department}${schedule}`, 'muted'));
      }
      item.append(people);
    }
    list.append(item);
  }
  roomsEl.replaceChildren(building.rooms.length ? list : el('p', 'No rooms listed yet.', 'muted'));
}

function renderMessage(title, message) {
  titleEl.textContent = title;
  descriptionEl.textContent = message;
  roomsEl.replaceChildren();
}

// --- public API -----------------------------------------------------------------------
export async function selectBuilding(objectName) {
  inflight?.abort();
  inflight = new AbortController();

  renderMessage('Loading…', '');
  try {
    const building = await fetchBuilding(objectName, inflight.signal);
    if (!building) {
      renderMessage('Not mapped yet', `No database record for "${objectName}".`);
      return;
    }
    renderBuilding(building);
    // Tell the rest of the app (the 3D viewer highlights it, chat.js narrows its answers).
    document.dispatchEvent(new CustomEvent('building-selected', { detail: building }));
  } catch (error) {
    if (error.name === 'AbortError') return; // superseded by a newer click: ignore
    console.error(error);
    renderMessage('Something went wrong', 'Could not load building data. Please try again.');
  }
}

/** One button per building: works by keyboard and screen reader, and without WebGL. */
export async function renderBuildingMenu() {
  try {
    const response = await fetch(`${API_BASE}/buildings`);
    if (!response.ok) throw new Error(`API error ${response.status}`);
    for (const b of await response.json()) {
      if (!b.spline_object_name) continue;
      const button = el('button', b.name);
      button.type = 'button';
      button.addEventListener('click', () => selectBuilding(b.spline_object_name));
      const item = el('li');
      item.append(button);
      buildingListEl.append(item);
    }
  } catch (error) {
    console.error(error);
  }
}
