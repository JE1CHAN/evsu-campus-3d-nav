/**
 * Page entry point.
 * The building list (accessible fallback) is started FIRST. The 3D viewer is loaded
 * afterwards with a dynamic import(), so if WebGL is unavailable (old phone, blocked GPU)
 * the viewer module throws here and is caught, while the list and the chat keep working.
 */
import { renderBuildingMenu } from './building-panel.js';

renderBuildingMenu();

try {
  await import('./campus-viewer.js');
} catch (error) {
  console.error('3D viewer failed to start:', error);
  document.querySelector('#map-status').textContent =
    'Your browser cannot show the 3D map. Use the building list below.';
}
