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
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-shown')));
    root.focus({ preventScroll: true });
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
  root.addEventListener('keydown', dismiss);

  return { show, dismiss, isVisible: () => visible };
}
