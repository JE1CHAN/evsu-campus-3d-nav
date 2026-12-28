import { config, prefersReducedMotion } from './config.js';

const root = document.documentElement;
const STORAGE_KEY = 'evsu-theme';

function read() {
  try { return sessionStorage.getItem(STORAGE_KEY); } catch { return null; }
}
function write(value) {
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, value);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { }
}

function syncThemeToggle(isDark) {
  const btn = document.querySelector('.rail__bottom .rail__item');
  if (!btn) return;

  btn.setAttribute('aria-pressed', String(isDark));
  btn.classList.toggle('is-on', isDark);

  const iconSwap = btn.querySelector('.t-icon-swap');
  if (iconSwap) {
    iconSwap.dataset.state = isDark ? 'b' : 'a';
  }
}

export function readSceneTokens() {
  const style = getComputedStyle(root);
  const get = (name) => style.getPropertyValue(name).trim();
  return {
    bg: get('--bg'),
    hemi: parseFloat(get('--scene-hemi')),
    sun: parseFloat(get('--scene-sun')),
    groundTint: get('--scene-ground-tint'),
    select: get('--scene-select'),
  };
}

export function initTheme({ button, state, onChange }) {
  function paint(theme) {
    const dark = theme === 'dark';
    root.dataset.theme = theme;
    syncThemeToggle(dark);
    state.textContent = dark ? 'On' : 'Off';
  }

  function set(theme, { animate = true, remember = true } = {}) {
    if (animate && !prefersReducedMotion()) {
      root.classList.add('theme-anim');
      setTimeout(() => root.classList.remove('theme-anim'), 200);
    }
    paint(theme);
    if (remember) write(theme === config.defaultTheme ? null : theme);
    onChange?.(theme);
  }

  button.addEventListener('click', () => set(root.dataset.theme === 'dark' ? 'light' : 'dark'));

  paint(read() === 'dark' ? 'dark' : config.defaultTheme);

  return {
    current: () => root.dataset.theme,
    set,
    reset() {
      write(null);
      if (root.dataset.theme !== config.defaultTheme) set(config.defaultTheme, { animate: false, remember: false });
    },
  };
}
