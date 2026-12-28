export function startIdleWatcher({ seconds, onIdle }) {
  let timer = null;
  let paused = true;
  let lastMove = 0;

  function arm() {
    clearTimeout(timer);
    if (paused) return;
    timer = setTimeout(() => {
      paused = true;
      onIdle();
    }, seconds * 1000);
  }

  function activity(event) {
    if (event.type === 'pointermove') {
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
