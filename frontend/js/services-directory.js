import { config, prefersReducedMotion } from './config.js';
import { icon } from './icons.js';

const DAY_NUMBERS = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function isOfficeOpenNow(office) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const weekday = DAY_NUMBERS[parts.find((part) => part.type === 'weekday')?.value];
    const hour = Number(parts.find((part) => part.type === 'hour')?.value)
      + Number(parts.find((part) => part.type === 'minute')?.value) / 60;
    if (
      !Array.isArray(office.open_days)
      || weekday === undefined
      || !Number.isFinite(hour)
      || !Number.isInteger(office.open_hour)
      || !Number.isFinite(office.close_hour)
    ) {
      return null;
    }
    return office.open_days.includes(weekday)
      && hour >= office.open_hour
      && hour < office.close_hour;
  } catch (error) {
    console.error('Could not determine office hours in Asia/Manila:', error);
    return null;
  }
}

function initInputClearDissolve(wrap, onCleared) {
  const input = wrap?.querySelector('input');
  const mirror = wrap?.querySelector('.t-clear-mirror');
  const placeholder = wrap?.querySelector('.t-clear-placeholder');
  const glow = wrap?.querySelector('.t-clear-glow');
  const button = wrap?.querySelector('.t-clear-btn');
  const canvas = document.createElement('canvas').getContext('2d');
  if (!input || !mirror || !placeholder || !glow || !button) return () => {};

  let clearTimer = null;
  let keepFocus = false;

  function finishClear() {
    clearTimeout(clearTimer);
    wrap.classList.remove('is-clearing');
    mirror.textContent = '';
    mirror.removeAttribute('style');
    placeholder.removeAttribute('style');
    glow.style.background = '';
    if (keepFocus) input.focus({ preventScroll: true });
    keepFocus = false;
  }

  function sync() {
    const hasValue = input.value.length > 0;
    wrap.classList.toggle('has-value', hasValue);
    button.disabled = !hasValue;
    if (hasValue) mirror.textContent = input.value.replace(/ /g, '\u00a0');
  }

  function buildGlow(text) {
    if (!canvas) return 'radial-gradient(ellipse at 35% 100%, currentColor, transparent 70%)';
    const style = getComputedStyle(input);
    canvas.font = style.font;
    const dark = document.documentElement.dataset.theme === 'dark';
    const rgb = dark ? '255,255,255' : '161,23,41';
    const width = Math.max(wrap.clientWidth, 1);
    const left = parseFloat(style.paddingLeft) || 44;
    const layers = [];
    let offset = 0;

    text.split(/(\s+)/).forEach((segment) => {
      const segmentWidth = canvas.measureText(segment).width;
      if (segment.trim()) {
        const center = left + offset + segmentWidth / 2;
        const spread = Math.max(segmentWidth * 0.7, 12);
        const at = `${Math.min(100, Math.max(0, (center / width) * 100)).toFixed(1)}% 100%`;
        layers.push(`radial-gradient(ellipse ${spread}px 10px at ${at}, rgba(${rgb},0.24), transparent)`);
      }
      offset += segmentWidth;
    });
    return layers.join(', ');
  }

  function clearWithAnimation() {
    if (!input.value || wrap.classList.contains('is-clearing')) return;
    keepFocus = document.activeElement === input;
    const text = input.value;
    mirror.textContent = text.replace(/ /g, '\u00a0');
    input.value = '';
    button.disabled = true;
    wrap.classList.remove('has-value');
    onCleared();

    if (prefersReducedMotion()) {
      sync();
      finishClear();
      return;
    }

    const rootStyle = getComputedStyle(document.documentElement);
    const total = parseFloat(rootStyle.getPropertyValue('--clear-dur')) || 1000;
    const delay = parseFloat(rootStyle.getPropertyValue('--glow-delay')) || 0;
    const outFly = parseFloat(rootStyle.getPropertyValue('--clear-out-fly')) || 12;
    const inFly = parseFloat(rootStyle.getPropertyValue('--clear-in-fly')) || 12;
    const blur = parseFloat(rootStyle.getPropertyValue('--clear-blur')) || 2;

    mirror.style.opacity = '1';
    mirror.style.transform = 'translateY(0)';
    mirror.style.filter = 'blur(0)';
    placeholder.style.opacity = '0';
    placeholder.style.transform = `translateY(-${inFly}px)`;
    placeholder.style.filter = `blur(${blur}px)`;
    glow.style.background = buildGlow(text);
    wrap.classList.add('is-clearing');
    clearTimer = setTimeout(finishClear, total + delay);
    requestAnimationFrame(() => {
      mirror.style.transform = `translateY(${outFly}px)`;
      mirror.style.opacity = '0';
      mirror.style.filter = `blur(${blur}px)`;
      placeholder.style.transform = 'translateY(0)';
      placeholder.style.opacity = '1';
      placeholder.style.filter = 'blur(0)';
    });
  }

  button.addEventListener('pointerdown', (event) => {
    if (document.activeElement === input) event.preventDefault();
  });
  button.addEventListener('click', clearWithAnimation);
  input.addEventListener('input', () => {
    if (wrap.classList.contains('is-clearing')) finishClear();
    sync();
  });
  sync();
  return sync;
}

function renderCheckboxRow(label, key, checked) {
  return `
    <li class="req-item${checked ? ' is-checked' : ''}">
      <button type="button" class="req-checkbox t-check" role="checkbox"
              aria-checked="${checked}" aria-label="${escapeHtml(label)}"
              data-check-key="${escapeHtml(key)}">
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1.5 6.2 4.7 9.5 10.5 2" />
        </svg>
      </button>
      <span class="req-label">${escapeHtml(label)}</span>
    </li>
  `;
}

function renderMapButton({ buildingId, buildingName, meshName, fallbackLabel }) {
  const canFocus = typeof meshName === 'string' && meshName.length > 0;
  const label = canFocus ? 'Show on map' : 'Map location unavailable';
  return `
    <button type="button" class="bulletin-map-btn t-learn"
            data-building-id="${escapeHtml(buildingId ?? '')}"
            data-building-name="${escapeHtml(buildingName || fallbackLabel)}"
            data-building-mesh="${escapeHtml(meshName || '')}"
            ${canFocus ? '' : 'disabled'}>
      <span>${label}</span>
      ${canFocus ? `
        <span class="t-learn-chevron" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
               stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path class="t-learn-arm t-learn-arm-top" d="M6 4l4 4" />
            <path class="t-learn-arm t-learn-arm-bot" d="M10 8l-4 4" />
          </svg>
        </span>
      ` : ''}
    </button>
  `;
}

export function initServicesDirectory({
  apiBase = config.apiBase,
  onShowOnMap,
  onAskAgila,
  onOpenChange,
} = {}) {
  const panel = document.getElementById('services-panel');
  const closeButton = document.getElementById('services-close-btn');
  const navButton = document.getElementById('nav-services-btn');
  const headerText = document.getElementById('services-header-text');
  const pageSlide = document.getElementById('services-page-slide');
  const pages = pageSlide ? [...pageSlide.querySelectorAll('.services-page')] : [];
  const searchWrap = document.getElementById('services-search-wrap');
  const searchInput = document.getElementById('services-search-input');
  const calloutButton = document.getElementById('open-clearance-guide-btn');
  const calloutMeta = document.getElementById('clearance-callout-meta');
  const guideBackButton = document.getElementById('guide-back-btn');
  const guideProgress = document.getElementById('guide-progress');
  const guideContent = document.getElementById('guide-content');
  const tabsBar = document.getElementById('services-tabs');
  const tabs = tabsBar ? [...tabsBar.querySelectorAll('.t-tab')] : [];
  const tabsPill = tabsBar?.querySelector('.t-tabs-pill');
  const skeleton = document.getElementById('services-skel');
  const skeletonLayer = skeleton?.querySelector('.t-skel-skeleton');
  const list = document.getElementById('services-list');
  const toast = document.getElementById('bulletin-toast');

  if (!panel || !list || !searchInput) return null;

  let isOpen = false;
  let activePage = 1;
  let activeCategory = 'all';
  let searchQuery = '';
  let offices = [];
  let guides = [];
  let loadState = 'idle';
  let requestId = 0;
  let activeRequest = null;
  let toastTimer = null;
  let headerTimer = null;
  let wantedOffice = null;       // slug to show once the directory has loaded
  let wantedGuide = 'clearance';
  const checkedKeys = new Set();
  let syncSearchClearButton = () => {};

  function movePill(tab, animate = true) {
    if (!tabsPill || !tab) return;
    const offset = tab.offsetLeft - (tabs[0]?.offsetLeft ?? 0);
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

  function setCategory(tab) {
    tabs.forEach((item) => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
    });
    activeCategory = tab.dataset.category || 'all';
    list.setAttribute('aria-labelledby', tab.id);
    movePill(tab);
    renderOffices();
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => setCategory(tab));
    tab.addEventListener('keydown', (event) => {
      const index = tabs.indexOf(tab);
      let nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[nextIndex].focus();
      setCategory(tabs[nextIndex]);
    });
  });

  window.addEventListener('resize', () => {
    if (isOpen && activePage === 1) {
      movePill(tabs.find((tab) => tab.getAttribute('aria-selected') === 'true'), false);
    }
  });
  window.setInterval(refreshOfficeStatuses, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshOfficeStatuses();
  });

  function showHeader() {
    clearTimeout(headerTimer);
    headerText?.classList.remove('is-hiding');
    headerText?.classList.remove('is-shown');
    if (headerText) {
      void headerText.offsetHeight;
      headerText.classList.add('is-shown');
    }
  }

  function hideHeader() {
    if (!headerText) return;
    headerText.classList.add('is-hiding');
    headerText.classList.remove('is-shown');
    headerTimer = setTimeout(() => headerText.classList.remove('is-hiding'), 200);
  }

  function showPage(pageNumber) {
    if (
      pageNumber === 1
      && activePage === 2
      && searchQuery.trim().toLocaleLowerCase() === 'clearance'
    ) {
      searchQuery = '';
      searchInput.value = '';
      syncSearchClearButton();
      renderOffices();
    }
    activePage = pageNumber;
    pageSlide.dataset.page = String(pageNumber);
    pages.forEach((page) => {
      const active = Number(page.dataset.pageId) === pageNumber;
      page.setAttribute('aria-hidden', String(!active));
      page.inert = !active;
    });
    if (pageNumber === 2) {
      const heading = guideContent?.querySelector('.guide-intro h3');
      heading?.focus({ preventScroll: true });
    } else {
      searchInput.focus({ preventScroll: true });
    }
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
    skeleton?.classList.add('is-revealed');
  }

  function showToast(message) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-open');
    toastTimer = setTimeout(() => toast.classList.remove('is-open'), 2800);
  }

  function showEmptyState(title, message, retry = false) {
    list.innerHTML = `
      <div class="services-empty">
        <img src="assets/agila_no_answer_found.png" alt="" width="96" height="96">
        <strong>${escapeHtml(title)}</strong>
        <p>${escapeHtml(message)}</p>
        ${retry ? `
          <button type="button" class="services-retry-btn" data-services-retry>
            ${icon('rotate-cw', { size: 20 })} Try again
          </button>
        ` : ''}
      </div>
    `;
  }

  function renderOfficeCard(office) {
    const isOpenNow = isOfficeOpenNow(office);
    const statusText = isOpenNow === null ? 'Hours unavailable' : isOpenNow ? 'Open now' : 'Closed';
    const location = office.building_name
      ? `${office.building_name} · ${office.room_or_floor}`
      : office.room_or_floor;
    const services = Array.isArray(office.services) ? office.services : [];
    const autoOpen = searchQuery.trim().length > 0;
    const detailsId = `office-services-${office.id}`;
    const buttonId = `office-accordion-${office.id}`;

    return `
      <article class="office-card" role="listitem" data-office-slug="${escapeHtml(office.slug)}">
        <div class="office-card-top">
          <div class="office-card-head">
            <h3 class="office-name">${escapeHtml(office.name)}</h3>
            <span class="office-status-pill"
                  data-open-now="${isOpenNow === null ? 'unknown' : String(isOpenNow)}"
                  ${isOpenNow === null ? 'data-state="unknown"' : ''}>
              ${escapeHtml(statusText)}
            </span>
          </div>
          <p class="office-desc">${escapeHtml(office.what_it_does)}</p>
          <div class="office-facts">
            <div>
              <span class="office-fact-label">Office hours</span>
              <span class="office-fact-value">
                ${icon('clock-3', { size: 18 })}${escapeHtml(office.hours_label)}
              </span>
            </div>
            <div>
              <span class="office-fact-label">Building &amp; room</span>
              <span class="office-fact-value">
                ${icon('map-pin', { size: 18 })}${escapeHtml(location)}
              </span>
            </div>
          </div>
          <div class="office-card-actions">
            ${renderMapButton({
              buildingId: office.building_id,
              buildingName: office.building_name,
              meshName: office.building_mesh_name,
              fallbackLabel: office.name,
            })}
          </div>
        </div>
        ${services.length ? `
          <div class="office-acc t-acc" data-open="${autoOpen}">
            <button type="button" class="office-acc-head t-acc-head" id="${buttonId}"
                    aria-expanded="${autoOpen}" aria-controls="${detailsId}">
              <span>
                Services &amp; requirements
                <span class="office-acc-meta">· ${services.length}
                  ${services.length === 1 ? 'service' : 'services'}
                </span>
              </span>
              <span class="t-acc-chevron" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
                     stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
                     stroke-linejoin="round">
                  <path d="M4 6.5 8 10.5l4-4" />
                </svg>
              </span>
            </button>
            <div class="t-acc-panel" id="${detailsId}" aria-labelledby="${buttonId}"
                 aria-hidden="${!autoOpen}" ${autoOpen ? '' : 'inert'}>
              <div class="t-acc-panel-inner">
                <div class="office-acc-inner">
                  ${services.map((service) => {
                    const requirements = Array.isArray(service.requirements)
                      ? service.requirements
                      : [];
                    const tags = [service.processing_time, service.fee_note]
                      .filter(Boolean)
                      .map(escapeHtml)
                      .join(' · ');
                    return `
                      <section class="service-block">
                        <div class="service-block-head">
                          <h4 class="service-block-title">${escapeHtml(service.title)}</h4>
                          ${tags ? `<span class="service-block-tags">${tags}</span>` : ''}
                        </div>
                        ${service.description
                          ? `<p class="service-block-desc">${escapeHtml(service.description)}</p>`
                          : ''}
                        ${requirements.length
                          ? `<ul class="req-list">
                              ${requirements.map((requirement, index) => {
                                const key = `service-${service.id}-${index}`;
                                return renderCheckboxRow(
                                  requirement,
                                  key,
                                  checkedKeys.has(key),
                                );
                              }).join('')}
                            </ul>`
                          : '<p class="service-block-desc">No documents listed.</p>'}
                      </section>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>
        ` : ''}
      </article>
    `;
  }

  function renderOffices() {
    if (loadState === 'error') {
      showEmptyState(
        'Services could not load',
        'Check the connection and try loading the directory again.',
        true,
      );
      return;
    }

    const query = searchQuery.trim().toLocaleLowerCase();
    const filtered = offices.filter((office) => {
      if (activeCategory !== 'all' && office.category !== activeCategory) return false;
      if (!query) return true;
      const serviceText = (office.services || [])
        .flatMap((service) => [
          service.title,
          service.description || '',
          ...(service.requirements || []),
        ])
        .join(' ');
      return [
        office.name,
        office.slug,
        office.category,
        office.what_it_does,
        office.hours_label,
        office.room_or_floor,
        office.building_name || '',
        serviceText,
      ].some((value) => value.toLocaleLowerCase().includes(query));
    });

    if (!filtered.length) {
      showEmptyState(
        offices.length ? 'No matching offices or requirements' : 'No offices are listed yet',
        offices.length
          ? 'Try Registrar, TOR, SASO, or open the clearance guide above.'
          : 'The directory will appear here when campus office data is available.',
      );
      return;
    }

    list.innerHTML = `<div class="office-list" role="list">
      ${filtered.map(renderOfficeCard).join('')}
    </div>`;
  }

  function refreshOfficeStatuses() {
    if (loadState !== 'ready') return;
    list.querySelectorAll('.office-card').forEach((card) => {
      const office = offices.find((item) => item.slug === card.dataset.officeSlug);
      const pill = card.querySelector('.office-status-pill');
      if (!office || !pill) return;
      const isOpenNow = isOfficeOpenNow(office);
      pill.textContent = isOpenNow === null ? 'Hours unavailable' : isOpenNow ? 'Open now' : 'Closed';
      pill.dataset.openNow = isOpenNow === null ? 'unknown' : String(isOpenNow);
      if (isOpenNow === null) pill.dataset.state = 'unknown';
      else pill.removeAttribute('data-state');
    });
  }

  function updateGuideProgress(guide) {
    if (!guideProgress || !guide) return;
    let total = 0;
    let checked = 0;
    guide.steps.forEach((step) => {
      step.bring.forEach((_, index) => {
        total += 1;
        if (checkedKeys.has(`guide-${guide.slug}-${step.step}-${index}`)) checked += 1;
      });
    });
    guideProgress.textContent = `${checked} of ${total} items checked`;
  }

  function renderGuide(slug = 'clearance') {
    const guide = guides.find((item) => item.slug === slug);
    if (!guide || !guideContent) {
      if (guideContent) {
        guideContent.innerHTML = `
          <div class="services-empty">
            <strong>Guide not available</strong>
            <p>This walkthrough is not in the current directory. Return to the office list or try again later.</p>
          </div>
        `;
      }
      return false;
    }

    updateGuideProgress(guide);
    guideContent.dataset.activeGuideSlug = guide.slug;
    guideContent.innerHTML = `
      <div class="guide-intro">
        <h3 tabindex="-1">${escapeHtml(guide.question_title)}</h3>
        <p>${escapeHtml(guide.summary)}</p>
      </div>
      ${guide.steps.map((step) => {
        const location = step.building_name
          ? `${step.building_name} · ${step.room_or_floor}`
          : step.room_or_floor;
        return `
          <article class="guide-step-card">
            <span class="guide-step-num" aria-hidden="true">${escapeHtml(step.step)}</span>
            <div class="guide-step-content">
              <p class="guide-step-office">${escapeHtml(step.office_name)}</p>
              <h4 class="guide-step-title">${escapeHtml(step.title)}</h4>
              <p class="guide-step-action">${escapeHtml(step.action)}</p>
              <div class="guide-step-meta">
                <span>${icon('clock-3', { size: 18 })}${escapeHtml(step.hours_label)}</span>
                <span>${icon('map-pin', { size: 18 })}${escapeHtml(location)}</span>
              </div>
              <ul class="req-list">
                ${step.bring.map((item, index) => {
                  const key = `guide-${guide.slug}-${step.step}-${index}`;
                  return renderCheckboxRow(item, key, checkedKeys.has(key));
                }).join('')}
              </ul>
              ${renderMapButton({
                buildingId: step.building_id,
                buildingName: step.building_name,
                meshName: step.building_mesh_name,
                fallbackLabel: step.office_name,
              })}
            </div>
          </article>
        `;
      }).join('')}
      <div class="guide-footer-agila">
        <span>Missing a document or special case?</span>
        <button type="button" class="guide-agila-btn" id="guide-ask-agila-btn">
          Ask AGILA
        </button>
      </div>
    `;
    return true;
  }

  function updateClearanceCallout() {
    const guide = guides.find((item) => item.slug === 'clearance');
    if (calloutButton) calloutButton.disabled = !guide;
    if (calloutMeta && guide) {
      calloutMeta.textContent =
        `${guide.steps.length} offices in order · checklist and map stops`;
    } else if (calloutMeta && loadState === 'error') {
      calloutMeta.textContent = 'Clearance guide could not load. Try again.';
    }
  }

  async function loadServices() {
    const currentRequest = ++requestId;
    activeRequest?.abort();
    activeRequest = new AbortController();
    loadState = 'loading';
    resetSkeleton();
    list.setAttribute('aria-busy', 'true');

    try {
      const endpoint = `${apiBase.replace(/\/$/, '')}/services`;
      const response = await fetch(endpoint, { signal: activeRequest.signal });
      if (!response.ok) throw new Error(`Services request failed (${response.status})`);
      const data = await response.json();
      if (
        !data
        || !Array.isArray(data.offices)
        || !Array.isArray(data.guides)
      ) {
        throw new Error('Services response has an invalid shape');
      }
      if (currentRequest !== requestId) return;

      offices = data.offices;
      guides = data.guides;
      loadState = 'ready';
      renderOffices();
      renderGuide(wantedGuide);
      showWantedOffice();
      updateClearanceCallout();
      if (searchQuery.trim().toLocaleLowerCase() === 'clearance') showPage(2);
    } catch (error) {
      if (error.name === 'AbortError' || currentRequest !== requestId) return;
      console.error('Could not load campus services:', error);
      offices = [];
      guides = [];
      loadState = 'error';
      renderOffices();
      renderGuide('clearance');
      updateClearanceCallout();
      showToast('Could not load campus services. Try again.');
    } finally {
      if (currentRequest === requestId) {
        list.removeAttribute('aria-busy');
        requestAnimationFrame(revealContent);
      }
    }
  }

  /** Scroll to the office a search result asked for and open its services. */
  function showWantedOffice() {
    if (!wantedOffice || loadState !== 'ready') return;
    const card = list.querySelector(`[data-office-slug="${CSS.escape(wantedOffice)}"]`);
    wantedOffice = null;
    if (!card) return;
    card.querySelector('.t-acc[data-open="false"] .t-acc-head')?.click();
    list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top;
  }

  function open({ guideSlug = null, officeSlug = null } = {}) {
    if (!isOpen) {
      isOpen = true;
      panel.dataset.open = 'true';
      panel.setAttribute('aria-hidden', 'false');
      panel.inert = false;
      navButton?.setAttribute('aria-expanded', 'true');
      showHeader();
      requestAnimationFrame(() => {
        movePill(tabs.find((tab) => tab.getAttribute('aria-selected') === 'true'), false);
      });
      onOpenChange?.(true);
    }
    wantedOffice = officeSlug;
    if (guideSlug) {
      wantedGuide = guideSlug;
      if (loadState === 'ready') {
        renderGuide(guideSlug);
        showPage(2);
      } else {
        showPage(2);
      }
    } else {
      if (officeSlug) {          // the card may be hidden by an earlier filter
        searchQuery = '';
        searchInput.value = '';
        syncSearchClearButton();
        setCategory(tabs[0]);
      }
      showPage(1);
      showWantedOffice();
    }
    if (loadState === 'idle' || loadState === 'error') void loadServices();
  }

  function close({ restoreFocus = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    panel.dataset.open = 'false';
    panel.setAttribute('aria-hidden', 'true');
    panel.inert = true;
    navButton?.setAttribute('aria-expanded', 'false');
    hideHeader();
    onOpenChange?.(false);
    if (restoreFocus) navButton?.focus({ preventScroll: true });
  }

  function openClearanceGuide() {
    open({ guideSlug: 'clearance' });
  }

  function handleEscape() {
    if (!isOpen) return false;
    if (activePage === 2) {
      showPage(1);
      return true;
    }
    close({ restoreFocus: true });
    return true;
  }

  function resetChecklists() {
    requestId += 1;
    activeRequest?.abort();
    activeRequest = null;
    checkedKeys.clear();
    searchQuery = '';
    searchInput.value = '';
    syncSearchClearButton();
    if (loadState === 'loading') {
      loadState = 'idle';
      list.removeAttribute('aria-busy');
    }
    activeCategory = 'all';
    const allTab = tabs.find((tab) => tab.dataset.category === 'all');
    if (allTab) {
      tabs.forEach((tab) => {
        const selected = tab === allTab;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      });
      movePill(allTab, false);
    }
    showPage(1);
    if (loadState === 'ready') {
      renderOffices();
      renderGuide('clearance');
    }
  }

  syncSearchClearButton = initInputClearDissolve(searchWrap, () => {
    searchQuery = '';
    renderOffices();
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderOffices();
    if (searchQuery.trim().toLocaleLowerCase() === 'clearance') {
      if (loadState === 'ready' && renderGuide('clearance')) showPage(2);
      return;
    }
    if (activePage === 2) showPage(1);
  });

  calloutButton?.addEventListener('click', openClearanceGuide);
  guideBackButton?.addEventListener('click', () => showPage(1));
  closeButton?.addEventListener('click', () => close({ restoreFocus: true }));

  panel.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const accordion = target.closest('.t-acc-head');
    if (accordion) {
      const section = accordion.closest('.t-acc');
      const next = section.dataset.open !== 'true';
      section.dataset.open = String(next);
      accordion.setAttribute('aria-expanded', String(next));
      const content = section.querySelector('.t-acc-panel');
      content?.setAttribute('aria-hidden', String(!next));
      if (content) content.inert = !next;
      return;
    }

    const checkbox = target.closest('.t-check');
    if (checkbox) {
      const key = checkbox.dataset.checkKey;
      const next = checkbox.getAttribute('aria-checked') !== 'true';
      checkbox.setAttribute('aria-checked', String(next));
      checkbox.closest('.req-item')?.classList.toggle('is-checked', next);
      if (next) checkedKeys.add(key);
      else checkedKeys.delete(key);
      const guide = guides.find((item) => item.slug === guideContent.dataset.activeGuideSlug);
      if (activePage === 2) updateGuideProgress(guide);
      return;
    }

    if (target.closest('[data-services-retry]')) {
      void loadServices();
      return;
    }

    const mapButton = target.closest('.bulletin-map-btn');
    if (mapButton && !mapButton.disabled) {
      const payload = {
        buildingId: mapButton.dataset.buildingId
          ? Number(mapButton.dataset.buildingId)
          : null,
        buildingName: mapButton.dataset.buildingName || '',
        meshName: mapButton.dataset.buildingMesh || '',
      };
      close();
      const focused = onShowOnMap?.(payload) === true;
      showToast(
        focused
          ? `Showing ${payload.buildingName} on the map`
          : 'The map is not ready yet. Please try again.',
      );
      if (!focused) navButton?.focus({ preventScroll: true });
      return;
    }

    if (target.closest('#guide-ask-agila-btn')) {
      close();
      onAskAgila?.('How do I get a student clearance at EVSU-OCC?');
    }
  });

  return {
    open,
    openClearanceGuide,
    close,
    isOpen: () => isOpen,
    handleEscape,
    resetChecklists,
  };
}
