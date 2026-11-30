/**
 * Theme (light / dark).
 * Sets <html data-theme="...">, keeps every [data-theme-toggle] button in sync, and announces
 * changes with a 'theme-changed' event so the 3D scene can follow.
 * The choice lives in memory only: a page reload or an idle reset ('kiosk-reset') goes back to light.
 */
const DEFAULT_THEME = 'light';
const root = document.documentElement;
let current = DEFAULT_THEME;

const SVG_OPEN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const ICON_MOON = `${SVG_OPEN}<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
const ICON_SUN =
  `${SVG_OPEN}<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/>` +
  '<path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/>' +
  '<path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';

export function getTheme() {
  return current;
}

function syncButtons() {
  const dark = current === 'dark';
  for (const button of document.querySelectorAll('[data-theme-toggle]')) {
    button.setAttribute('aria-pressed', String(dark));
    const icon = button.querySelector('[data-theme-icon]');
    const label = button.querySelector('[data-theme-label]');
    if (icon) icon.innerHTML = dark ? ICON_SUN : ICON_MOON; // shows what a tap will switch TO
    if (label) label.textContent = dark ? 'Light mode' : 'Dark mode';
  }
}

export function setTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') return;
  current = theme;
  root.dataset.theme = theme;
  syncButtons();
  document.dispatchEvent(new CustomEvent('theme-changed', { detail: { theme } }));
}

export function toggleTheme() {
  setTheme(current === 'dark' ? 'light' : 'dark');
}

for (const button of document.querySelectorAll('[data-theme-toggle]')) {
  button.addEventListener('click', toggleTheme);
}
document.addEventListener('kiosk-reset', () => setTheme(DEFAULT_THEME));
setTheme(DEFAULT_THEME);