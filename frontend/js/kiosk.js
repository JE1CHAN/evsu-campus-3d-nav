/**
 * Kiosk lock-down: no right-click / long-press menu, no text selection, no page zoom.
 * Everything INSIDE the 3D canvas is left alone, so drag and pinch still move the map.
 * (CSS adds the rest: user-select: none and touch-action.)  Add ?dev to the URL to switch it off.
 */
export function lockKiosk({ canvas, enabled }) {
  if (!enabled) return;
  const outsideCanvas = (event) => !canvas.contains(event.target);

  document.addEventListener('contextmenu', (event) => {
    if (outsideCanvas(event)) event.preventDefault();
  });

  for (const type of ['selectstart', 'dragstart']) {
    document.addEventListener(type, (event) => {
      if (event.target.closest?.('input, textarea')) return; // typing in the chat box must work
      event.preventDefault();
    });
  }

  // Safari pinch gestures zoom the whole page; the canvas uses pointer events, so this is safe.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault());
  }

  // Trackpad pinch arrives as ctrl + wheel.
  document.addEventListener('wheel', (event) => {
    if (event.ctrlKey) event.preventDefault();
  }, { passive: false });

  // Ctrl/Cmd and + - 0 would zoom the page.
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && ['+', '=', '-', '0'].includes(event.key)) event.preventDefault();
  });
}
