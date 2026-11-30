/**
 * Welcome screen.
 * show()    covers everything; the lines rise in one after another (CSS: .t-stagger.is-shown).
 * dismiss() fades the screen out (700 ms) and gives the page back. A tap anywhere dismisses it.
 * The page behind is `inert` while the welcome is up, so keys and touches cannot reach it.
 */
export function createWelcome({ root, startButton, pageParts, autoDismissMs, fadeMs = 700, onDismiss }) {
  let visible = false;
  let autoTimer = null;
  let hideTimer = null;

  function show({ waitForTap = false } = {}) {
    clearTimeout(autoTimer);
    clearTimeout(hideTimer);
    visible = true;
    root.hidden = false;
    root.dataset.state = 'visible';
    root.classList.remove('is-shown');
    pageParts.forEach((part) => { part.inert = true; });
    // Two frames, so the browser paints the hidden state before the lines animate in.
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-shown')));
    root.focus({ preventScroll: true });   // the dialog itself, so no focus ring shows on touch screens
    if (!waitForTap && autoDismissMs > 0) autoTimer = setTimeout(dismiss, autoDismissMs);
  }

  function dismiss() {
    if (!visible) return;
    visible = false;
    clearTimeout(autoTimer);
    root.dataset.state = 'leaving';
    pageParts.forEach((part) => { part.inert = false; });
    onDismiss?.();
    hideTimer = setTimeout(() => {
      root.hidden = true;
      root.classList.remove('is-shown');
    }, fadeMs + 50);
  }

  root.addEventListener('click', dismiss);
  root.addEventListener('keydown', dismiss);      // keyboard: any key starts

  return { show, dismiss, isVisible: () => visible };
}
