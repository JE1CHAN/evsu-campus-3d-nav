/**
 * Light / dark theme.
 * The theme is just  <html data-theme="light|dark">  : tokens.css does the rest.
 * The 3D scene is not CSS, so it reads the same tokens through readSceneTokens().
 * The choice is kept for the current session only (sessionStorage); the idle reset clears it.
 */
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
  } catch { /* storage blocked: the theme still works, it just is not remembered */ }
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

  const label = btn.querySelector('.rail__label');
  if (label) {
    label.textContent = isDark ? 'Light mode' : 'Dark mode';
  }
}

/** Colours and light levels for the 3D scene, taken from the CSS variables. */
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
    /** Idle reset: back to the default theme, and forget the visitor's choice. */
    reset() {
      write(null);
      if (root.dataset.theme !== config.defaultTheme) set(config.defaultTheme, { animate: false, remember: false });
    },
  };
}
