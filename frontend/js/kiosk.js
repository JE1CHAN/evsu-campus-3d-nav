export function lockKiosk({ canvas, enabled }) {
  if (!enabled) return;
  const outsideCanvas = (event) => !canvas.contains(event.target);

  document.addEventListener('contextmenu', (event) => {
    if (outsideCanvas(event)) event.preventDefault();
  });

  for (const type of ['selectstart', 'dragstart']) {
    document.addEventListener(type, (event) => {
      if (event.target.closest?.('input, textarea')) return;
      event.preventDefault();
    });
  }

  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault());
  }

  document.addEventListener('wheel', (event) => {
    if (event.ctrlKey) event.preventDefault();
  }, { passive: false });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && ['+', '=', '-', '0'].includes(event.key)) event.preventDefault();
  });
}
