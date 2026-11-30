/**
 * 3D campus viewer (three.js)
 * ---------------------------
 * Loads  models/campus.glb , lets the user orbit/zoom, and turns a CLICK on a building into
 * selectBuilding(<name of the clicked 3D object>)  ->  fetch() to FastAPI  ->  side panel.
 *
 * NAMING RULE (the whole bridge depends on it)
 *   Every clickable building in the .glb is an object named  building_<code>  (e.g. building_it)
 *   and the same string is stored in buildings.spline_object_name in MySQL.
 *   Use only lowercase letters, digits and underscores: three.js strips dots and spaces from
 *   names, so Blender's "building_it.001" would become "building_it001" and not match.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { selectBuilding } from './building-panel.js';
import { getTheme } from './theme.js';

const MODEL_URL = 'models/campus.glb';
const BUILDING_PREFIX = 'building_';
const HIGHLIGHT_COLOR = 0x7a1f2b; // EVSU maroon
const CLICK_MOVE_TOLERANCE_PX = 5; // pointer moved more than this = it was a drag, not a click

const canvas = document.querySelector('#campus-canvas');
const statusEl = document.querySelector('#map-status');

// --- scene basics ---------------------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfe3f1);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);
camera.position.set(80, 90, 120);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // 3x phone screens: don't pay 9x pixels

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a7a, 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(100, 200, 80);
scene.add(sun);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.05; // can't go below the ground
controls.listenToKeyEvents(canvas);          // arrow keys pan when the canvas has focus

// --- render on demand: no GPU work while nothing moves (saves phone battery) ----------
let needsRender = true;
let focusTarget = null; // THREE.Vector3 the camera is gliding toward after a selection

renderer.setAnimationLoop(() => {
  const controlsMoved = controls.update(); // true while the user is dragging/damping
  if (focusTarget) {
    controls.target.lerp(focusTarget, 0.12);
    if (controls.target.distanceTo(focusTarget) < 0.05) focusTarget = null;
    needsRender = true;
  }
  if (controlsMoved || needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
  }
});

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (w === 0 || h === 0) return;
  renderer.setSize(w, h, false); // false: CSS controls the size
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  needsRender = true;
}
new ResizeObserver(resize).observe(canvas);

// --- finding buildings inside the loaded model ---------------------------------------
const buildingRoots = new Map(); // name -> top-level Object3D of that building
let modelRoot = null;

function hasBuildingName(node) {
  return node.name.startsWith(BUILDING_PREFIX);
}

/** Walk UP from a clicked mesh and return the TOPMOST ancestor named building_*.
 *  (A building made of several materials becomes a group with children like building_it_1,
 *  so the topmost match is the real building.) */
function findBuildingRoot(object) {
  let found = null;
  for (let node = object; node; node = node.parent) {
    if (hasBuildingName(node)) found = node;
  }
  return found;
}

function indexBuildings() {
  buildingRoots.clear();
  modelRoot.traverse((node) => {
    if (hasBuildingName(node) && findBuildingRoot(node) === node) buildingRoots.set(node.name, node);
  });
}

// --- highlight ------------------------------------------------------------------------
// Materials are often shared between buildings, so we swap in a CLONE for the selected one
// instead of tinting the shared material (which would light up every white building).
let highlighted = null;


// --- theme: the 3D scene follows light/dark ------------------------------------------
const SCENE_THEME = {
  light: { hemi: 1.6, sun: 1.8, ground: 1 },
  dark:  { hemi: 0.55, sun: 0.7, ground: 0.45 }, // ground: brightness multiplier
};
let sceneRadius = 100;           // updated once the model has loaded
const groundMaterials = [];

/** Clone the ground materials once so tinting them never touches materials shared with buildings. */
function prepareGround() {
  groundMaterials.length = 0;
  modelRoot.traverse((node) => {
    if (!/^_?ground/i.test(node.name)) return; // "_GroundMap", "Ground", "ground"
    node.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.groundPrepared) return;
      mesh.userData.groundPrepared = true;
      const cloned = [].concat(mesh.material).map((m) => m.clone());
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      for (const m of cloned) {
        if (!m.color) continue;
        m.userData.baseColor = m.color.clone();
        groundMaterials.push(m);
      }
    });
  });
}

function applyTheme() {
  const t = SCENE_THEME[getTheme()] ?? SCENE_THEME.light;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--scene-bg').trim() || '#e9e4da';
  scene.background = new THREE.Color(bg);
  scene.fog = new THREE.Fog(bg, sceneRadius * 1.5, sceneRadius * 5); // fades only the far edges
  hemi.intensity = t.hemi;
  sun.intensity = t.sun;
  for (const m of groundMaterials) m.color.copy(m.userData.baseColor).multiplyScalar(t.ground);
  needsRender = true;
}
document.addEventListener('theme-changed', applyTheme);
applyTheme();
function setHighlight(root) {
  if (highlighted) {
    highlighted.traverse((n) => {
      if (n.isMesh && n.userData.originalMaterial) {
        n.material.dispose?.();
        n.material = n.userData.originalMaterial;
        delete n.userData.originalMaterial;
      }
    });
    highlighted = null;
  }
  if (root) {
    root.traverse((n) => {
      if (!n.isMesh) return;
      n.userData.originalMaterial = n.material;
      const clone = n.material.clone();
      if (clone.emissive) {
        clone.emissive.setHex(HIGHLIGHT_COLOR);
        clone.emissiveIntensity = 0.6;
      }
      n.material = clone;
    });
    highlighted = root;
  }
  needsRender = true;
}

// The panel announces every selection (3D click OR menu button), so both stay in sync.
document.addEventListener('building-selected', (event) => {
  const root = buildingRoots.get(event.detail.spline_object_name);
  setHighlight(root ?? null);
  if (root) {
    focusTarget = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  }
});

// --- clicking (distinguish a click from an orbit-drag) --------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

/** @returns {THREE.Object3D|null} the building under the screen position, if any */
function pickBuilding(clientX, clientY) {
  if (!modelRoot) return null;
  const rect = canvas.getBoundingClientRect();
  pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(modelRoot, true)[0]; // nearest surface only
  return hit ? findBuildingRoot(hit.object) : null;      // trees/roads/ground -> null
}

let pointerStart = null;
canvas.addEventListener('pointerdown', (e) => {
  pointerStart = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointerup', (e) => {
  if (!pointerStart) return;
  const moved = Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y);
  pointerStart = null;
  if (moved > CLICK_MOVE_TOLERANCE_PX) return; // that was an orbit/pan, not a click
  const root = pickBuilding(e.clientX, e.clientY);
  if (root) selectBuilding(root.name);
});

// Pointer cursor over buildings (throttled to one raycast per frame).
let hoverQueued = false;
canvas.addEventListener('pointermove', (e) => {
  if (hoverQueued || e.buttons !== 0) return;
  hoverQueued = true;
  requestAnimationFrame(() => {
    hoverQueued = false;
    canvas.style.cursor = pickBuilding(e.clientX, e.clientY) ? 'pointer' : '';
  });
});

// --- loading --------------------------------------------------------------------------
/** Frame the whole model: camera looks at its centre from a distance that fits it. */
function frameModel(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const entrance = root.getObjectByName('entrance');
  const radius = Math.max(size.x, size.z, 1);
  if (entrance) {
    const entranceBounds = new THREE.Box3().setFromObject(entrance);
    const entrancePosition = entranceBounds.getCenter(new THREE.Vector3());
    const outsideDirection = new THREE.Vector3(
      entrancePosition.x - center.x,
      0,
      entrancePosition.z - center.z,
    ).normalize();
    const eyePosition = entrancePosition.clone().addScaledVector(outsideDirection, radius * 0.065);
    eyePosition.y = entranceBounds.min.y + 1.65;
    const lookTarget = entrancePosition.clone().addScaledVector(outsideDirection, -radius * 0.05);
    lookTarget.y = eyePosition.y + 0.4;

    controls.target.copy(lookTarget);
    camera.position.copy(eyePosition);
    controls.minDistance = Math.max(2, radius * 0.025);
    camera.near = 0.1;
  } else {
    controls.target.copy(center);
    const viewDirection = new THREE.Vector3(0.6, 0.8, 0.9).normalize();
    camera.position.copy(center).addScaledVector(viewDirection, radius * 0.95);
    controls.minDistance = radius * 0.15;
    camera.near = radius / 500;
  }
  controls.maxDistance = radius * 2.5;
  camera.far = radius * 20;
  camera.updateProjectionMatrix();
  controls.update();
}

function loadModel() {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader().setDecoderPath('vendor/addons/libs/draco/gltf/'); // for Draco-compressed .glb
  loader.setDRACOLoader(draco);

  loader.load(
    MODEL_URL,
    (gltf) => {
      modelRoot = gltf.scene;
      scene.add(modelRoot);
      indexBuildings();
      const modelSize = new THREE.Box3().setFromObject(modelRoot).getSize(new THREE.Vector3());
      sceneRadius = Math.max(modelSize.x, modelSize.z, 1);
      prepareGround();
      applyTheme();
      frameModel(modelRoot);
      needsRender = true;
      draco.dispose();
      statusEl.textContent = buildingRoots.size
        ? `3D map ready. Click a building (${buildingRoots.size} clickable).`
        : `3D map loaded, but no objects are named "${BUILDING_PREFIX}…" so nothing is clickable yet.`;
      console.info('Clickable buildings:', [...buildingRoots.keys()]);
    },
    (progress) => {
      // `total` is 0 when the server doesn't send Content-Length (then just show megabytes).
      const loaded = (progress.loaded / 1e6).toFixed(1);
      statusEl.textContent = progress.total
        ? `Loading 3D map… ${Math.round((progress.loaded / progress.total) * 100)}%`
        : `Loading 3D map… ${loaded} MB`;
    },
    (error) => {
      console.error(error);
      statusEl.textContent = `3D map unavailable (could not load ${MODEL_URL}). Use the building list below.`;
    },
  );
}

loadModel();
