/**
 * Info panel: the four lists (Buildings, Offices, Facilities, Help) and the
 * building detail view.
 *
 * selectBuilding(objectName) -> GET /api/buildings/by-object/<name> -> detail view
 * `objectName` is the 3D object's name in the .glb and must equal buildings.spline_object_name
 * in MySQL (the column name is a leftover from the Spline plan).
 *
 * Database text is only ever inserted with textContent, never as HTML.
 */
import { icon } from './icons.js';
import { config } from './config.js';
import { credits } from './credits.js';
import { closeFacultyProfile, renderBuildingDirectorySections } from './building-panel-sections.js';
import { getTrendingQuestions } from './faq-service.js';

const TITLES = {
  buildings: 'Buildings',
  offices: 'Offices',
  facilities: 'Facilities',
  help: 'Help',
};

/** Tiny element helper: el('p', 'note', 'Hello') */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconSpan(name, size = 24) {
  const span = el('span');
  span.innerHTML = icon(name, { size }); // static string from icons.js, not user data
  span.style.display = 'contents';
  return span;
}

function buttonWithIcon(className, iconName, label) {
  const button = el('button', className);
  button.type = 'button';
  button.append(iconSpan(iconName), document.createTextNode(label));
  return button;
}

export function createInfoPanel({
  panel, titleEl, bodyEl, closeButton, apiBase, groups,
  onOpenChange, onSectionChange, onBuildingSelected, onAskAgila, onAskTrendingQuestion,
}) {
  let isOpen = false;
  let listSection = 'buildings';   // which list "Back" returns to
  let currentBuilding = null;
  let buildingsCache = null;
  let inflight = null;
  let renderId = 0;                // ignores answers that arrive after a newer screen was shown

  // --- data ------------------------------------------------------------------------------
  async function getBuildings() {
    if (buildingsCache) return buildingsCache;
    const response = await fetch(`${apiBase}/buildings`);
    if (!response.ok) throw new Error(`API error ${response.status}`);
    const all = await response.json();
    buildingsCache = all.filter((b) => b.spline_object_name).sort((a, b) => a.name.localeCompare(b.name));
    return buildingsCache;
  }

  // --- shell -----------------------------------------------------------------------------
  function setOpen(open) {
    if (open === isOpen) return;
    isOpen = open;
    panel.dataset.open = String(open);
    panel.inert = !open;
    onOpenChange?.(open);
  }

  function show(title, ...content) {
    titleEl.textContent = title;
    bodyEl.replaceChildren(...content);
    bodyEl.scrollTop = 0;
  }

  function errorNote(message, retry) {
    const box = el('div', 'note note--error');
    const head = el('div', 'note__head');
    head.append(iconSpan('triangle-alert'), document.createTextNode(message));
    const retryButton = buttonWithIcon('btn', 'rotate-cw', 'Try again');
    retryButton.addEventListener('click', retry);
    box.append(head, retryButton);
    return box;
  }

  // --- lists -----------------------------------------------------------------------------
  function buildingRow(b) {
    const row = el('li');
    const button = el('button', 'row');
    button.type = 'button';
    button.append(iconSpan('building-2'), document.createTextNode(b.name));
    button.addEventListener('click', () => selectBuilding(b.spline_object_name));
    row.append(button);
    return row;
  }

  function officeRow(office) {
    const row = el('li');
    const button = el('button', 'row');
    button.type = 'button';
    const copy = el('span');
    const detail = [office.building.name, office.floor].filter(Boolean).join(' · ');
    copy.append(el('span', undefined, office.name), el('span', 'row__detail', detail));
    button.append(iconSpan('concierge-bell'), copy);
    button.addEventListener('click', () => selectBuilding(office.building.spline_object_name, office.id));
    row.append(button);
    return row;
  }

  /** Not cached: offices added on the admin page show up without restarting the kiosk. */
  async function getOffices() {
    const response = await fetch(`${apiBase}/buildings/offices`);
    if (!response.ok) throw new Error(`API error ${response.status}`);
    return response.json();
  }

  function renderRows(list, rows) {
    list.replaceChildren(...rows.map(buildingRow));
    return list;
  }

  async function showList(section) {
    const id = ++renderId;
    inflight?.abort();
    listSection = section === 'help' ? listSection : section;
    currentBuilding = null;
    setOpen(true);
    onSectionChange?.(section);

    if (section === 'help') { showHelp(id); return; }

    show(TITLES[section], el('p', 'note', 'Loading…'));
    try {
      if (section === 'offices') {
        const offices = await getOffices();
        if (id !== renderId) return;
        const list = el('ul', 'list');
        list.append(...offices.map(officeRow));
        show(TITLES.offices, offices.length ? list
          : el('p', 'note', 'No offices are listed yet. Try Buildings, or ask AGILA.'));
        return;
      }

      const all = await getBuildings();
      if (id !== renderId) return;

      if (section === 'buildings') {
        show(TITLES.buildings, renderRows(el('ul', 'list'), all));
        return;
      }

      const wanted = groups[section] ?? [];
      const rows = wanted.map((name) => all.find((b) => b.spline_object_name === name)).filter(Boolean);
      if (!rows.length) {
        show(TITLES[section], el('p', 'note', `Nothing is listed under ${TITLES[section]} yet. Try Buildings, or ask AGILA.`));
        return;
      }
      show(TITLES[section], renderRows(el('ul', 'list'), rows));
    } catch (error) {
      if (id !== renderId) return;
      console.error(error);
      show(TITLES[section], errorNote('Couldn\'t load the list.', () => showList(section)));
    }
  }

  function showHelp(id) {
    const steps = el('div', 'help-steps');
    steps.append(
      el('p', undefined, 'Use the search bar to find a building, room, office, person, service or event.'),
      el('p', undefined, 'Tap a building to see its details and walking route from the main gate.'),
      el('p', undefined, 'Drag to turn the map. Pinch, or use the plus and minus buttons, to zoom.'),
      el('p', undefined, 'Tap the chat button and ask AGILA where something is.'),
    );
    const trendingSection = el('section');
    trendingSection.append(el('h3', 'section-title', 'Trending questions'));
    const trendingList = el('div');
    trendingSection.append(trendingList);
    const keyboard = el('div', 'kbd-only');
    const specs = el('dl', 'specs');
    for (const [label, key] of [['Search the campus', '/'], ['Close chat or panel', 'Esc']]) {
      const row = el('div');
      const dd = el('dd');
      dd.append(el('kbd', 'keycap', key));
      row.append(el('dt', undefined, label), dd);
      specs.append(row);
    }
    keyboard.append(el('h3', 'section-title', 'Keyboard'), specs);
    const aboutList = el('ul', 'list');
    const aboutRow = el('li');
    const aboutButton = buttonWithIcon('row', 'users', credits.aboutTitle);
    aboutButton.addEventListener('click', () => showCredits(id));
    aboutRow.append(aboutButton);
    aboutList.append(aboutRow);
    const pose = el('img', 'help__pose');
    pose.src = config.poses.help;
    pose.alt = '';                      // decorative
    pose.width = pose.height = 160;
    show(TITLES.help, pose, steps, trendingSection, keyboard, aboutList);
    loadTrendingQuestions(trendingList, id);
  }

  function showCredits(id) {
    const content = el('div', 'help-steps credits');
    content.append(
      el('h3', 'credits__project', credits.project),
      el('p', undefined, credits.school),
    );

    const thanks = el('section', 'credits__section');
    thanks.append(
      el('h3', 'section-title', credits.thanksTitle),
      el('p', undefined, credits.thanks),
    );

    const builtBy = el('section', 'credits__section');
    builtBy.append(el('h3', 'section-title', credits.builtByTitle));
    const names = el('ul', 'credits__names');
    credits.builtBy.forEach((name) => names.append(el('li', undefined, name)));
    builtBy.append(names);

    content.append(thanks, builtBy, el('p', 'credits__year', credits.year));
    const back = buttonWithIcon('btn credits__back', 'chevron-left', credits.backLabel);
    back.addEventListener('click', () => showHelp(id));
    show(credits.aboutTitle, content, back);
  }

  async function loadTrendingQuestions(container, id, refresh = false) {
    container.replaceChildren(el('p', 'note', 'Loading trending questions…'));
    try {
      const questions = await getTrendingQuestions({ refresh });
      if (id !== renderId) return;
      if (!questions.length) {
        container.replaceChildren(el('p', 'note', 'No trending questions available yet.'));
        return;
      }

      const chips = el('div', 'chips');
      for (const question of questions) {
        const button = el('button', 'chip', question);
        button.type = 'button';
        button.addEventListener('click', () => onAskTrendingQuestion?.(question));
        chips.append(button);
      }
      container.replaceChildren(chips);
    } catch (error) {
      if (id !== renderId) return;
      console.error('Could not load trending questions:', error);
      container.replaceChildren(
        errorNote("Couldn't load trending questions.", () =>
          loadTrendingQuestions(container, id, true)
        )
      );
    }
  }

  // --- building detail -------------------------------------------------------------------
  function renderBuilding(building) {
    const lede = building.description
      ? el('p', 'building__lede', building.description)
      : el('p', 'building__lede building__lede--empty', 'No description yet.');

    const directoryContainer = el('div', 'building__directory');
    renderBuildingDirectorySections(
      directoryContainer,
      building.directory_offices,
      building.directory_rooms,
    );

    const actions = el('div', 'building__actions');
    const ask = buttonWithIcon('btn btn--solid', 'message-circle', 'Ask AGILA about this building');
    ask.addEventListener('click', () => onAskAgila?.(building));
    const back = buttonWithIcon('btn', 'chevron-left', `Back to ${TITLES[listSection]}`);
    back.addEventListener('click', () => showList(listSection));
    actions.style.display = 'flex';
    actions.style.flexDirection = 'column';
    actions.style.alignItems = 'flex-start';
    actions.style.gap = 'var(--s3)';
    actions.append(ask, back);

    show(building.name, lede, directoryContainer, actions);
  }

  /** `officeId` opens that office's staff list, for a search result that points at it. */
  async function selectBuilding(objectName, officeId = null) {
    const id = ++renderId;
    inflight?.abort();
    inflight = new AbortController();
    setOpen(true);
    onSectionChange?.(listSection);
    show('Loading…', el('p', 'note', 'One moment…'));

    try {
      const response = await fetch(`${apiBase}/buildings/by-object/${encodeURIComponent(objectName)}`, { signal: inflight.signal });
      if (id !== renderId) return;
      if (response.status === 404) {
        show('Not mapped yet', el('p', 'note', 'This building has no record in the database yet.'));
        return;
      }
      if (!response.ok) throw new Error(`API error ${response.status}`);
      const building = await response.json();
      if (id !== renderId) return;
      currentBuilding = building;
      renderBuilding(building);
      titleEl.focus({ preventScroll: true });
      if (officeId) {
        const office = bodyEl.querySelector(`[data-office-id="${CSS.escape(officeId)}"]`);
        office?.querySelector('.t-acc-head').click();
        office?.querySelector('[data-staff-more]')?.click();   // the person may be past the first few
        office?.scrollIntoView({ block: 'nearest' });
      }
      onBuildingSelected?.(building);
    } catch (error) {
      if (error.name === 'AbortError' || id !== renderId) return;
      console.error(error);
      show('Something went wrong', errorNote('Couldn\'t load this building.', () => selectBuilding(objectName, officeId)));
    }
  }

  closeButton.addEventListener('click', () => close());

  function close() {
    renderId++;
    inflight?.abort();
    currentBuilding = null;
    closeFacultyProfile();
    setOpen(false);
  }

  return {
    open: showList,
    selectBuilding,
    close,
    isOpen: () => isOpen,
    currentBuildingId: () => currentBuilding?.id ?? null,
    buildingName: async (objectName) =>
      (await getBuildings()).find((b) => b.spline_object_name === objectName)?.name,
  };
}