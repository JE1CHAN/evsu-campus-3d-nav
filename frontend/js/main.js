/**
 * Page entry point: creates the parts and connects them.
 *
 *   welcome --closes--> map intro --1.5 s--> AGILA greets
 *   rail / map tap / AGILA "Show on map" --> info panel --> map highlight + pin
 *   search bar --> info panel, Services or Events
 *   no input for 90 s --> idle reset --> welcome again
 *
 * The map module is loaded with import() so that a browser without WebGL shows the
 * "Map couldn't load" message while the rail, lists and chat keep working.
 */
import { config } from './config.js';
import { hydrateIcons } from './icons.js';
import { initTheme, readSceneTokens } from './theme.js';
import { createSideNav } from './side-nav.js';
import { createWelcome } from './welcome-intro.js';
import { createMapLoader } from './map-loader.js';
import { createInfoPanel } from './building-panel.js';
import { createChat } from './chat.js';
import { createCampusSearch } from './campus-search.js';
import { initEventsBulletin } from './events-bulletin.js';
import { initServicesDirectory } from './services-directory.js';
import { sendMessage } from './chat-service.js';
import { startIdleWatcher } from './idle-reset.js';
import { lockKiosk } from './kiosk.js';

const $ = (selector) => document.querySelector(selector);

hydrateIcons();
lockKiosk({ canvas: $('#campus-canvas'), enabled: !config.dev });

let viewer = null;          // the map, once it has loaded
let mapLoaded = false;
let introPending = true;    // play the camera intro the next time the welcome closes
let greetTimer = null;
let chat = null;
let eventsBulletin = null;
let servicesDirectory = null;

const routeStatus = $('#map-route');
const routeCopy = $('#map-route-copy');

function formatRouteName(objectName) {
  return objectName
    .replace(/^building_/, '')
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

let currentRoute = null;

async function updateRouteStatus(route) {
  currentRoute = route;
  if (!route) { routeStatus.hidden = true; return; }
  const name = await panel.buildingName(route.objectName).catch(() => null) ?? formatRouteName(route.objectName);
  if (route !== currentRoute) return;   // cleared or changed while the name was loading
  routeStatus.hidden = false;
  routeStatus.dataset.state = route.available ? 'ready' : 'unavailable';
  routeCopy.textContent = route.available
    ? `Main Gate to ${name}`
    : `No mapped walkway to ${name} yet.`;
}

// --- parts ---------------------------------------------------------------------------------
const theme = initTheme({
  button: $('#theme-toggle'), icons: $('#theme-icons'), label: $('#theme-label'), state: $('#theme-state'),
  onChange: () => viewer?.applyTheme(readSceneTokens()),
});

const nav = createSideNav({
  rail: $('#rail'), menuButton: $('#rail-menu'),
  onSelect(section) {
    clearTimeout(greetTimer);
    if (section === 'events') {
      if (eventsBulletin?.isOpen()) eventsBulletin.close({ restoreFocus: false });
      else eventsBulletin?.open();
      return;
    }

    if (section === 'services') {
      if (servicesDirectory?.isOpen()) servicesDirectory.close();
      else servicesDirectory?.open();
      return;
    }

    if (section === 'map') {
      eventsBulletin?.close({ restoreFocus: false });
      servicesDirectory?.close();
      panel.close();
      viewer?.clearSelection();
      viewer?.resetView();
      nav.setActive('map');
    } else {
      eventsBulletin?.close({ restoreFocus: false });
      servicesDirectory?.close();
      panel.open(section);
    }
  },
});

const panel = createInfoPanel({
  panel: $('#info-panel'), titleEl: $('#panel-title'), bodyEl: $('#panel-body'), closeButton: $('#panel-close'),
  apiBase: config.apiBase, groups: config.groups,
  onOpenChange: (open) => {
    if (open) {
      clearTimeout(greetTimer);
      eventsBulletin?.close({ restoreFocus: false });
      servicesDirectory?.close();
      chat?.close();
    }
    updateInset();
    if (!open) nav.setActive('map');
  },
  onSectionChange: (section) => nav.setActive(section),
  onBuildingSelected: (building) => viewer?.focusBuilding(building.spline_object_name),
  onAskAgila(building) {
    chat.open();
    chat.send(`Tell me about the ${building.name}`);
  },
  onAskTrendingQuestion(question) {
    panel.close();
    chat.open();
    chat.send(question);
  },
});

chat = createChat({
  toggle: $('#chat-toggle'), toggleIcons: $('#chat-icons'), toggleLabel: $('#chat-toggle-label'),
  panel: $('#chat-panel'), closeButton: $('#chat-close'), log: $('#chat-log'),
  form: $('#chat-form'), input: $('#chat-input'), sendButton: $('#chat-send'),
  sendMessage,
  getBuildingId: () => panel.currentBuildingId(),
  onShowOnMap(target) {
    if (window.innerWidth <= 800) chat.close();   // on phones the chat would cover the map
    panel.selectBuilding(target.object_name);
  },
  onOpenChange: (open) => {
    if (open) {
      clearTimeout(greetTimer);
      eventsBulletin?.close({ restoreFocus: false });
      servicesDirectory?.close();
    }
    document.documentElement.dataset.chatOpen = String(open);
  },
  onOpenServicesGuide: () => servicesDirectory?.openClearanceGuide(),
});

eventsBulletin = initEventsBulletin({
  apiBase: config.apiBase,
  refreshMs: config.eventsRefreshMs,
  panel: $('#events-panel'),
  closeButton: $('#bulletin-close-btn'),
  refreshButton: $('#bulletin-refresh-btn'),
  headerText: $('#bulletin-header-text'),
  count: $('#bulletin-count'),
  skeleton: $('#bulletin-skel'),
  list: $('#bulletin-list'),
  tabsBar: $('#bulletin-tabs'),
  navButton: document.querySelector('[data-section="events"]'),
  navBadge: $('#events-nav-badge'),
  navBadgeCount: $('#events-nav-badge-count'),
  toast: $('#bulletin-toast'),
  onOpenChange(open) {
    document.documentElement.dataset.eventsOpen = String(open);
    if (open) {
      clearTimeout(greetTimer);
      panel.close();
      chat.close();
      servicesDirectory?.close();
      nav.setActive('events');
    } else {
      nav.setActive('map');
    }
  },
  onShowOnMap({ meshName }) {
    const focused = viewer?.focusBuilding(meshName) ?? false;
    if (focused) {
      nav.setActive('map');
      $('#campus-canvas').focus({ preventScroll: true });
    }
    return focused;
  },
});

servicesDirectory = initServicesDirectory({
  apiBase: config.apiBase,
  onOpenChange(open) {
    document.documentElement.dataset.servicesOpen = String(open);
    if (open) {
      clearTimeout(greetTimer);
      panel.close();
      eventsBulletin?.close({ restoreFocus: false });
      chat.close();
      nav.setActive('services');
    } else {
      nav.setActive('map');
    }
    updateInset();
  },
  onShowOnMap({ meshName }) {
    const focused = viewer?.focusBuilding(meshName) ?? false;
    if (focused) {
      nav.setActive('map');
      $('#campus-canvas').focus({ preventScroll: true });
    }
    return focused;
  },
  onAskAgila(prompt) {
    chat.open();
    chat.send(prompt);
  },
});

const search = createCampusSearch({
  form: $('#search'), input: $('#search-input'), clearButton: $('#search-clear'),
  results: $('#search-results'), status: $('#search-status'), list: $('#search-list'), askButton: $('#search-ask'),
  apiBase: config.apiBase,
  findEvents: (query) => eventsBulletin?.find(query) ?? [],
  onOpen() {
    clearTimeout(greetTimer);
    if (window.innerWidth <= 800) chat.close();   // on phones the chat would cover the results
  },
  onPick(item) {
    if (item.event) eventsBulletin?.open();
    else if (item.type === 'guide') servicesDirectory?.open({ guideSlug: item.slug });
    else if (item.slug) {
      servicesDirectory?.open({ officeSlug: item.slug });
      viewer?.focusBuilding(item.object_name);
    } else panel.selectBuilding(item.object_name, item.directory_office_id);
  },
  onAskAgila(question) {
    chat.open();
    chat.send(question);
  },
});

const welcome = createWelcome({
  root: $('#welcome'), startButton: $('#welcome-start'),
  pageParts: [$('.app'), $('#chat-toggle')],
  autoDismissMs: config.welcomeAutoDismissMs,
  onDismiss() {
    idle.resume();
    maybePlayIntro();
    setTimeout(() => { if (!welcome.isVisible()) setWelcomePose('welcome'); }, 800);   // after the fade-out
    clearTimeout(greetTimer);
    greetTimer = setTimeout(() => { chat.open(); chat.greet(); }, config.chatGreetingDelayMs);
  },
});

const loader = createMapLoader({
  root: $('#map-loader'), progressBox: $('#loader-progress'), status: $('#loader-status'),
  bar: $('#loader-bar'), fill: $('#loader-fill'), errorBox: $('#loader-error'),
  retryButton: $('#loader-retry'), onRetry: () => loadMap(),
});

const idle = startIdleWatcher({ seconds: config.idleSeconds, onIdle: resetKiosk });

// --- map ----------------------------------------------------------------------------------
function updateInset() {
  if (!viewer) return;
  const el = $('#info-panel');
  if (!panel.isOpen()) viewer.setInset({});
  else if (window.innerWidth > 800) viewer.setInset({ left: el.offsetWidth });
  else viewer.setInset({ bottom: el.offsetHeight });
}
window.addEventListener('resize', updateInset);

function maybePlayIntro() {
  if (viewer && mapLoaded && introPending && !welcome.isVisible()) {
    introPending = false;
    viewer.playIntro();
  }
}

async function loadMap() {
  loader.start();
  try {
    if (!viewer) {
      const { createMapCanvas } = await import('./campus-viewer.js');
      viewer = createMapCanvas({
        canvas: $('#campus-canvas'), pin: $('#map-pin'), startMarker: $('#map-start'),
        onBuildingClick: (name) => panel.selectBuilding(name),
        onRouteChange: updateRouteStatus,
      });
      viewer.applyTheme(readSceneTokens());
    }
    await viewer.load({ onProgress: loader.progress, onParsing: loader.parsing });
    mapLoaded = true;
    loader.done();
    maybePlayIntro();
  } catch (error) {
    console.error('Map failed to load:', error);
    mapLoaded = false;
    loader.fail();
  }
}

$('#zoom-in').addEventListener('click', () => viewer?.zoomBy(0.7));
$('#zoom-out').addEventListener('click', () => viewer?.zoomBy(1 / 0.7));
$('#map-route-clear').addEventListener('click', () => viewer?.clearRoute());
$('#reset-view').addEventListener('click', () => {
  viewer?.clearSelection();
  viewer?.resetView();
});

// --- idle reset ---------------------------------------------------------------------------
/** The welcome shows AGILA waving; after an idle reset he is asleep on his branch. */
function setWelcomePose(name) {
  const img = $('.welcome__mascot');
  img.src = config.poses[name];
  img.alt = name === 'idle' ? 'AGILA, the EVSU eagle mascot, resting on a branch' : 'AGILA, the EVSU eagle mascot, waving hello';
}

function resetKiosk() {
  clearTimeout(greetTimer);
  search.clear();
  panel.close();
  eventsBulletin?.close({ restoreFocus: false });
  servicesDirectory?.close();
  servicesDirectory?.resetChecklists();
  chat.reset();
  theme.reset();
  nav.collapse();
  nav.setActive('map');
  viewer?.clearSelection();
  viewer?.resetView({ animate: false });
  introPending = true;
  setWelcomePose('idle');
  welcome.show({ waitForTap: config.welcomeWaitsForTapAfterIdle });
}

// Which input was used last: CSS shows the map's focus ring only after the Tab key.
document.addEventListener('pointerdown', () => { document.documentElement.dataset.pointer = ''; }, true);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') delete document.documentElement.dataset.pointer;
}, true);

// --- keyboard -----------------------------------------------------------------------------
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, textarea');
  if (event.key === 'Escape') {
    if (search.isOpen()) search.close();
    else if (chat.isOpen()) chat.close();
    else if (servicesDirectory?.handleEscape()) return;
    else if (eventsBulletin?.isOpen()) eventsBulletin.close({ restoreFocus: true });
    else if (panel.isOpen()) panel.close();
  } else if (event.key === '/' && !typing && !welcome.isVisible()) {
    event.preventDefault();
    eventsBulletin?.close({ restoreFocus: false });   // these two cover the search bar
    servicesDirectory?.close();
    search.focus();
  }
});

// --- start --------------------------------------------------------------------------------
// Load every pose now, so a picture never pops in late (the kiosk may be on a slow connection).
for (const src of Object.values(config.poses)) new Image().src = src;

welcome.show();     // the welcome plays while the map downloads behind it
loadMap();
