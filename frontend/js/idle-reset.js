/**
 * Idle watcher: calls onIdle() once after `seconds` without any touch, click, key or wheel.
 * main.js pauses it while the welcome screen is up (nobody is "using" the kiosk then).
 */
export function startIdleWatcher({ seconds, onIdle }) {
  let timer = null;
  let paused = true;
  let lastMove = 0;

  function arm() {
    clearTimeout(timer);
    if (paused) return;
    timer = setTimeout(() => {
      paused = true; // fire once; main.js calls resume() when the welcome closes
      onIdle();
    }, seconds * 1000);
  }

  function activity(event) {
    if (event.type === 'pointermove') {          // mouse/pen moves fire constantly: check ~4x a second
      const now = performance.now();
      if (now - lastMove < 250) return;
      lastMove = now;
    }
    arm();
  }

  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) {
    document.addEventListener(type, activity, { capture: true, passive: true });
  }

  return {
    resume() { paused = false; arm(); },
    pause() { paused = true; clearTimeout(timer); },
  };
}
