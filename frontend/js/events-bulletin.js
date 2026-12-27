import { icon } from './icons.js';

const TIME_ZONE = 'Asia/Manila';
const MONTH_FORMAT = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  timeZone: TIME_ZONE,
});
const DAY_FORMAT = new Intl.DateTimeFormat('en-PH', {
  day: 'numeric',
  timeZone: TIME_ZONE,
});
const TIME_FORMAT = new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});
const DATE_KEY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: TIME_ZONE,
});

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function parseCampusDate(value) {
  if (!value) return null;
  const iso = String(value);
  const zoned = /(?:Z|[+-]\d{2}:\d{2})$/i.test(iso) ? iso : `${iso}+08:00`;
  const date = new Date(zoned);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTimeRange(startValue, endValue) {
  const start = parseCampusDate(startValue);
  if (!start) return 'Date to be confirmed';
  const end = parseCampusDate(endValue);
  if (!end) return DATE_TIME_FORMAT.format(start);
  if (DATE_KEY_FORMAT.format(start) === DATE_KEY_FORMAT.format(end)) {
    return `${TIME_FORMAT.format(start)} – ${TIME_FORMAT.format(end)}`;
  }
  return `${DATE_TIME_FORMAT.format(start)} – ${DATE_TIME_FORMAT.format(end)}`;
}

export function initEventsBulletin({
  apiBase = '/api',
  panel,
  closeButton,
  refreshButton,
  headerText,
  count,
  skeleton,
  list,
  tabsBar,
  navButton,
  navBadge,
  navBadgeCount,
  toast,
  onShowOnMap,
  onOpenChange,
  refreshMs,
}) {
  if (!panel || !list) return null;

  const skeletonLayer = skeleton?.querySelector('.t-skel-skeleton');
  const tabs = tabsBar ? [...tabsBar.querySelectorAll('.t-tab')] : [];
  const tabsPill = tabsBar?.querySelector('.t-tabs-pill');
  let isOpen = false;
  let activeFilter = 'all';
  let allItems = [];
  let hasLoadedOnce = false;
  let loadState = 'loading';
  let toastTimer;
  let requestId = 0;
  let activeRequest;

  function movePill(tab, animate) {
    if (!tabsPill || !tab) return;
    const firstTabOffset = tabs[0]?.offsetLeft ?? 0;
    const offset = tab.offsetLeft - firstTabOffset;
    if (!animate) {
      tabsPill.style.transition = 'none';
      tabsPill.style.transform = `translateX(${offset}px)`;
      tabsPill.style.width = `${tab.offsetWidth}px`;
      void tabsPill.offsetWidth;
      tabsPill.style.removeProperty('transition');
      return;
    }
    tabsPill.style.transform = `translateX(${offset}px)`;
    tabsPill.style.width = `${tab.offsetWidth}px`;
  }

  function activeTab() {
    return tabs.find((tab) => tab.getAttribute('aria-selected') === 'true') ?? tabs[0];
  }

  function selectTab(tab) {
    tabs.forEach((item) => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    list.setAttribute('aria-labelledby', tab.id);
    activeFilter = tab.dataset.filter || 'all';
    movePill(tab, true);
    renderList();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      let nextIndex;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[nextIndex].focus();
      selectTab(tabs[nextIndex]);
    });
  });

  window.addEventListener('resize', () => movePill(activeTab(), false));

  function showToast(message, durationMs = 2800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-open');
    toastTimer = setTimeout(() => toast.classList.remove('is-open'), durationMs);
  }

  function showHeader() {
    if (!headerText) return;
    headerText.classList.remove('is-hiding');
    headerText.classList.remove('is-shown');
    void headerText.offsetHeight;
    headerText.classList.add('is-shown');
  }

  function hideHeader() {
    if (!headerText) return;
    headerText.classList.add('is-hiding');
    headerText.classList.remove('is-shown');
    setTimeout(() => headerText.classList.remove('is-hiding'), 200);
  }

  function resetSkeleton() {
    if (!skeleton || !skeletonLayer) return;
    skeleton.classList.add('is-resetting');
    skeleton.classList.remove('is-revealed');
    skeletonLayer.classList.remove('is-pulsing');
    void skeletonLayer.offsetWidth;
    skeleton.classList.remove('is-resetting');
    skeletonLayer.classList.add('is-pulsing');
  }

  function revealContent() {
    skeletonLayer?.classList.remove('is-pulsing');
    skeleton?.classList.add('is-revealed');
  }

  function updateBadge(value) {
    if (!navBadge || !navBadgeCount) return;
    navBadgeCount.textContent = value > 9 ? '9+' : String(value);
    navBadge.dataset.open = String(value > 0);
  }

  function renderEmpty() {
    if (loadState === 'error') {
      list.innerHTML = `
        <div class="bulletin-empty" role="status">
          <span class="bulletin-empty-icon">${icon('rotate-cw', { size: 32 })}</span>
          <strong>Couldn’t load the bulletin</strong>
          <span>Check your connection, then try again.</span>
          <button type="button" class="bulletin-retry-btn">Try again</button>
        </div>
      `;
      return;
    }

    const label = activeFilter === 'event'
      ? 'events'
      : activeFilter === 'announcement'
        ? 'announcements'
        : 'events or announcements';
    list.innerHTML = `
      <div class="bulletin-empty">
        <img src="assets/agila_idle.png" width="112" height="112" alt="" decoding="async">
        <strong>No upcoming ${label}</strong>
        <span>Check back when SASO shares its next update.</span>
      </div>
    `;
  }

  function renderList() {
    const filtered = activeFilter === 'all'
      ? allItems
      : allItems.filter((item) => item.category === activeFilter);
    if (count) count.textContent = `${filtered.length} ${filtered.length === 1 ? 'item' : 'items'}`;

    if (!filtered.length) {
      renderEmpty();
      return;
    }

    list.innerHTML = filtered.map((item) => {
      const start = parseCampusDate(item.starts_at);
      const month = start ? MONTH_FORMAT.format(start) : 'TBA';
      const day = start ? DAY_FORMAT.format(start) : '—';
      const title = escapeHtml(item.title || 'Untitled campus update');
      const category = item.category === 'announcement' ? 'Announcement' : 'Event';
      const venue = escapeHtml(item.venue_label || 'Venue to be confirmed');
      const status = item.status === 'confirmed'
        ? '<span class="bulletin-pill bulletin-pill--confirmed">Confirmed</span>'
        : '<span class="bulletin-pill bulletin-pill--tentative">Tentative</span>';
      const rawBuildingName = item.building_name || '';
      const buildingName = escapeHtml(rawBuildingName);
      const placeText = rawBuildingName && rawBuildingName !== item.venue_label
        ? `${venue} · ${buildingName}`
        : venue;
      const meshName = item.building_mesh_name || '';
      const canShowOnMap = Boolean(meshName);
      const mapName = buildingName || venue;

      return `
        <article class="bulletin-item">
          <time class="bulletin-date" datetime="${escapeHtml(item.starts_at || '')}">
            <span class="bulletin-date-month">${escapeHtml(month)}</span>
            <span class="bulletin-date-day">${escapeHtml(day)}</span>
          </time>
          <div class="bulletin-item-content">
            <div class="bulletin-item-pills">
              <span class="bulletin-pill bulletin-pill--category">${category}</span>
              ${status}
            </div>
            <h3 class="bulletin-item-title">${title}</h3>
            <p class="bulletin-item-meta">
              <span>${escapeHtml(formatTimeRange(item.starts_at, item.ends_at))}</span>
              <span class="bulletin-venue">
                ${icon('map-pin', { size: 19 })}
                <span>${placeText}</span>
              </span>
            </p>
            ${item.description ? `<p class="bulletin-description">${escapeHtml(item.description)}</p>` : ''}
            <button type="button" class="bulletin-map-btn t-learn"
                    data-building-mesh="${escapeHtml(meshName)}"
                    data-building-name="${escapeHtml(mapName)}"
                    ${canShowOnMap ? '' : 'disabled'}>
              <span>${canShowOnMap ? 'Show on map' : 'Map location unavailable'}</span>
              ${canShowOnMap ? `
                <svg class="t-learn-chevron" width="16" height="16" viewBox="0 0 16 16"
                     fill="none" stroke="currentColor" stroke-width="1.8"
                     stroke-linecap="round" aria-hidden="true">
                  <path class="t-learn-arm t-learn-arm-top" d="M6 4l4 4" />
                  <path class="t-learn-arm t-learn-arm-bot" d="M10 8l-4 4" />
                </svg>
              ` : ''}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  async function loadEvents({ silent = false } = {}) {
    const currentRequest = ++requestId;
    activeRequest?.abort();
    activeRequest = new AbortController();
    if (!silent) resetSkeleton();
    refreshButton?.setAttribute('aria-busy', 'true');
    if (refreshButton) refreshButton.disabled = true;

    try {
      const endpoint = `${apiBase.replace(/\/$/, '')}/events`;
      const response = await fetch(endpoint, { signal: activeRequest.signal });
      if (!response.ok) throw new Error(`Events request failed (${response.status})`);
      const data = await response.json();
      if (currentRequest !== requestId) return;
      if (!data || typeof data !== 'object') throw new Error('Events response was not valid JSON data');

      const items = Array.isArray(data.items) ? data.items : [];
      const unchanged = loadState === 'ready' && JSON.stringify(items) === JSON.stringify(allItems);
      allItems = items;
      loadState = 'ready';
      hasLoadedOnce = true;
      if (!unchanged) {   // a background refresh must not redraw what someone is reading
        updateBadge(allItems.length);
        renderList();
      }

      if (data.calendar_status === 'fallback' && !silent) {
        showToast('Showing the saved campus schedule');
      }
    } catch (error) {
      if (error.name === 'AbortError' || currentRequest !== requestId) return;
      console.error('Could not load campus events:', error);
      if (silent && hasLoadedOnce) return;   // a missed background refresh keeps the current list
      if (!hasLoadedOnce) allItems = [];
      loadState = 'error';
      renderList();
      if (!silent) showToast('Could not load the bulletin. Try again.');
    } finally {
      if (currentRequest === requestId) {
        refreshButton?.removeAttribute('aria-busy');
        if (refreshButton) refreshButton.disabled = false;
        requestAnimationFrame(revealContent);
      }
    }
  }

  function setOpen(open, { restoreFocus = false } = {}) {
    if (open === isOpen) return;
    isOpen = open;
    panel.dataset.open = String(open);
    panel.setAttribute('aria-hidden', String(!open));
    panel.inert = !open;
    navButton?.setAttribute('aria-expanded', String(open));
    onOpenChange?.(open);

    if (open) {
      showHeader();
      requestAnimationFrame(() => movePill(activeTab(), false));
      if (!hasLoadedOnce) loadEvents();
    } else {
      hideHeader();
      if (restoreFocus) navButton?.focus({ preventScroll: true });
    }
  }

  function close(options = {}) {
    setOpen(false, options);
  }

  closeButton?.addEventListener('click', () => close({ restoreFocus: true }));
  refreshButton?.addEventListener('click', () => loadEvents());
  list.addEventListener('click', (event) => {
    const target = event.target instanceof Element
      ? event.target.closest('.bulletin-map-btn, .bulletin-retry-btn')
      : null;
    if (!target) return;
    if (target.matches('.bulletin-retry-btn')) {
      loadEvents();
      return;
    }
    if (target.disabled) return;

    const payload = {
      meshName: target.dataset.buildingMesh,
      buildingName: target.dataset.buildingName,
    };
    close();
    const focused = onShowOnMap?.(payload);
    if (focused === false) navButton?.focus({ preventScroll: true });
    showToast(
      focused === false
        ? 'That building is not available on the map yet'
        : `Showing ${payload.buildingName} on the map`,
    );
  });

  requestAnimationFrame(() => movePill(activeTab(), false));
  loadEvents({ silent: true });
  setInterval(() => loadEvents({ silent: true }), refreshMs);

  return {
    open: () => setOpen(true),
    close,
    isOpen: () => isOpen,
    refresh: () => loadEvents(),
    /** Up to three events whose title, venue or category contains every word (for the search bar). */
    find(query) {
      const words = query.toLocaleLowerCase().split(/\s+/);
      return allItems.filter((item) => {
        const text = [item.title, item.venue_label, item.building_name, item.category]
          .join(' ').toLocaleLowerCase();
        return words.every((word) => text.includes(word));
      }).slice(0, 3).map((item) => {
        const start = parseCampusDate(item.starts_at);
        const date = start && `${MONTH_FORMAT.format(start)} ${DAY_FORMAT.format(start)}`;
        return {
          type: item.category,
          title: item.title,
          detail: [date, item.venue_label].filter(Boolean).join(' · '),
          event: true,
        };
      });
    },
  };
}
