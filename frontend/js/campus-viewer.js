/**
 * Map canvas (three.js)
 * ---------------------
 * Same job as before: load models/campus.glb, orbit/zoom, and turn a tap on a building into
 * onBuildingClick(<name of the 3D object>). New in this version:
 *   - load() reports real download progress and can be called again (Retry)
 *   - applyTheme() changes background fog, light levels and the ground colour
 *   - a gold DOM pin follows the selected building
 *   - camera moves are short tweens (intro, reset, focus, zoom buttons)
 *   - setInset() keeps the selected building visible beside the open info panel
 *
 * NAMING RULE (the whole bridge depends on it)
 *   Every clickable building in the .glb is an object named  building_<code>  and the same
 *   string is stored in buildings.spline_object_name in MySQL. Lowercase letters, digits and
 *   underscores only: three.js strips dots and spaces from names.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { config, prefersReducedMotion } from './config.js';
import { createCampusRouting, loadUnityCampusRouting } from './campus-routing.js';

const CLICK_MOVE_TOLERANCE_PX = 5; // pointer moved more than this = it was a drag, not a tap
const INTRO_MS = 800;
const MOVE_MS = 600;
const ZOOM_MS = 250;

const easeOut = (t) => 1 - Math.pow(1 - t, 4);

/**
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {HTMLElement} options.pin                  the gold pin element (moved with CSS variables)
 * @param {HTMLElement} options.startMarker          the dot where the walking route begins (moved the same way)
 * @param {(objectName: string) => void} options.onBuildingClick
 * @param {(route: {objectName: string, available: boolean} | null) => void} options.onRouteChange
 */
export function createMapCanvas({ canvas, pin, startMarker, onBuildingClick, onRouteChange }) {
  // --- scene basics ------------------------------------------------------------------
  const scene = new THREE.Scene();                       // no background: the canvas is transparent
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);
  camera.position.set(80, 90, 120);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);                   // page colour shows through
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a7a, 1.7);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(100, 200, 80);
  scene.add(hemi, sun);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;           // can't go below the ground
  controls.listenToKeyEvents(canvas);                    // arrow keys pan when the canvas has focus

  let needsRender = true;
  let modelRoot = null;
  let radius = 100;                                      // rough size of the campus, set in frameModel
  let defaultPose = null;                                // {position, target} of the default view
  let buildingViewOffset = null;
  let buildingFocused = false;
  let selectColor = new THREE.Color(0x7b292b);
  let theme = null;
  let campusRouting = null;
  let routeGroup = null;

  // --- render on demand: no GPU work while nothing moves ------------------------------
  let tween = null;
  const inset = { left: 0, bottom: 0, toLeft: 0, toBottom: 0 };

  function applyInset() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (Math.abs(inset.left) < 0.5 && Math.abs(inset.bottom) < 0.5) camera.clearViewOffset();
    else camera.setViewOffset(w, h, -inset.left / 2, inset.bottom / 2, w, h); // shifts the picture away from the panel
    camera.updateProjectionMatrix();
  }

  renderer.setAnimationLoop(() => {
    const now = performance.now();
    let changed = false;

    if (tween) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      const e = easeOut(t);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
      if (t >= 1) tween = null;
      changed = true;
    }

    if (inset.left !== inset.toLeft || inset.bottom !== inset.toBottom) {
      const ease = prefersReducedMotion() ? 1 : 0.2;
      inset.left += (inset.toLeft - inset.left) * ease;
      inset.bottom += (inset.toBottom - inset.bottom) * ease;
      if (Math.abs(inset.toLeft - inset.left) < 0.5) inset.left = inset.toLeft;
      if (Math.abs(inset.toBottom - inset.bottom) < 0.5) inset.bottom = inset.toBottom;
      applyInset();
      changed = true;
    }

    if (controls.update() || changed || needsRender) {
      renderer.render(scene, camera);
      placeMarker(pin, pinAnchor);
      placeMarker(startMarker, routeStart);
      needsRender = false;
    }
  });

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);                       // false: CSS controls the size
    camera.aspect = w / h;
    applyInset();
    needsRender = true;
  }
  new ResizeObserver(resize).observe(canvas);

  /** Move the camera and its target; instant when the visitor prefers reduced motion. */
  function moveCamera(toPos, toTarget, duration) {
    if (prefersReducedMotion() || duration === 0) {
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      tween = null;
    } else {
      tween = {
        fromPos: camera.position.clone(), toPos: toPos.clone(),
        fromTarget: controls.target.clone(), toTarget: toTarget.clone(),
        start: performance.now(), duration,
      };
    }
    needsRender = true;
  }

  canvas.addEventListener('pointerdown', () => { tween = null; }); // touching the map cancels a glide

  // --- buildings -----------------------------------------------------------------------
  const buildingRoots = new Map();

  const hasBuildingName = (node) => node.name.startsWith(config.buildingPrefix);

  /** Walk UP from a clicked mesh and return the TOPMOST ancestor named building_*. */
  function findBuildingRoot(object) {
    let found = null;
    for (let node = object; node; node = node.parent) if (hasBuildingName(node)) found = node;
    return found;
  }

  function indexBuildings() {
    buildingRoots.clear();
    modelRoot.traverse((node) => {
      if (hasBuildingName(node) && findBuildingRoot(node) === node) buildingRoots.set(node.name, node);
    });
  }

  // --- ground tint (dark mode darkens the ground) --------------------------------------
  let ground = null;

  /** The ground is the biggest flat mesh that is not a building. */
  function findGround() {
    ground = null;
    const total = new THREE.Box3().setFromObject(modelRoot).getSize(new THREE.Vector3());
    const flatLimit = Math.max(total.x, total.z) * 0.05;
    let bestArea = 0;
    const size = new THREE.Vector3();
    modelRoot.traverse((node) => {
      if (!node.isMesh || findBuildingRoot(node) || Array.isArray(node.material)) return;
      new THREE.Box3().setFromObject(node).getSize(size);
      if (size.y <= flatLimit && size.x * size.z > bestArea) {
        bestArea = size.x * size.z;
        ground = node;
      }
    });
    if (ground) {
      ground.material = ground.material.clone();
      ground.userData.baseColor = ground.material.color.clone();
    }
  }

  // --- highlight -----------------------------------------------------------------------
  // Materials are shared between buildings, so the selected one gets CLONES to tint.
  let highlighted = null;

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
          clone.emissive.copy(selectColor);
          clone.emissiveIntensity = 0.6;
        }
        n.material = clone;
      });
      highlighted = root;
    }
    needsRender = true;
  }

  function clearRoute() {
    if (routeGroup) {
      scene.remove(routeGroup);
      routeGroup.traverse((node) => {
        node.geometry?.dispose();
        if (Array.isArray(node.material)) node.material.forEach((material) => material.dispose());
        else node.material?.dispose();
      });
      routeGroup = null;
    }
    routeStart = null;
    onRouteChange?.(null);
    needsRender = true;
  }

  function showRoute(root) {
    clearRoute();
    if (!campusRouting) {
      onRouteChange?.({ objectName: root.name, available: false });
      return null;
    }

    const points = campusRouting.pathTo(root);
    if (!points || points.length < 2) {
      onRouteChange?.({ objectName: root.name, available: false });
      return null;
    }

    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const segments = Math.min(800, Math.max(32, Math.ceil(curve.getLength() * 2)));
    routeGroup = new THREE.Group();

    const glow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, segments, radius * 0.0016, 8, false),
      new THREE.MeshBasicMaterial({ color: 0xf5c400, transparent: true, opacity: 0.24, depthWrite: false }),
    );
    const trail = new THREE.Mesh(
      new THREE.TubeGeometry(curve, segments, radius * 0.001, 6, false),
      new THREE.MeshBasicMaterial({ color: 0xffe15a, depthWrite: false }),
    );
    glow.renderOrder = trail.renderOrder = 3;
    routeGroup.add(glow, trail);

    scene.add(routeGroup);
    routeStart = points[0];
    onRouteChange?.({ objectName: root.name, available: true });
    needsRender = true;
    return points;
  }

  function getBuildingBounds(root) {
    if (root.name === 'building_technology') {
      const mainStructure = root.getObjectByName('Cube__37__1');
      if (mainStructure) return new THREE.Box3().setFromObject(mainStructure);
    }

    const bounds = new THREE.Box3();
    root.traverse((node) => {
      if (!node.isMesh || (root.name === 'building_canteen' && node.name === 'Cube__11_')) return;
      bounds.expandByObject(node);
    });
    return bounds;
  }

  // --- pin and route start marker -----------------------------------------------------------------------------
  let pinAnchor = null;
  let routeStart = null;
  const pinVector = new THREE.Vector3();

  function placeMarker(element, anchor) {
    if (!anchor) { element.dataset.visible = 'false'; return; }
    pinVector.copy(anchor).project(camera);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    element.style.setProperty('--x', `${(pinVector.x * 0.5 + 0.5) * w}px`);
    element.style.setProperty('--y', `${(-pinVector.y * 0.5 + 0.5) * h}px`);
    element.dataset.visible = String(pinVector.z < 1);       // false when the point is behind the camera
  }

  // --- clicking (a tap, not an orbit-drag) ---------------------------------------------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pickBuilding(clientX, clientY) {
    if (!modelRoot) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObject(modelRoot, true)[0];
    return hit ? findBuildingRoot(hit.object) : null;    // trees, roads, ground -> null
  }

  let pointerStart = null;
  canvas.addEventListener('pointerdown', (e) => {
    pointerStart = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!pointerStart) return;
    const moved = Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y);
    pointerStart = null;
    if (moved > CLICK_MOVE_TOLERANCE_PX) return;
    const root = pickBuilding(e.clientX, e.clientY);
    if (root) onBuildingClick(root.name);
  });

  // --- views ---------------------------------------------------------------------------
  function frameModel(root) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    radius = Math.max(size.x, size.z, 1);
    const position = new THREE.Vector3(center.x + radius * 0.6, center.y + radius * 0.8, center.z + radius * 0.9);
    buildingViewOffset = new THREE.Vector3(radius * 0.6, radius * 0.8, radius * 0.9).setLength(radius * 0.15);
    buildingFocused = false;
    const target = center.clone();
    const entrance = root.getObjectByName('entrance');
    if (entrance) {
      target.copy(new THREE.Box3().setFromObject(entrance).getCenter(new THREE.Vector3()));
      const outward = entrance.localToWorld(new THREE.Vector3(1, 0, 0))
        .sub(entrance.getWorldPosition(new THREE.Vector3()));
      outward.y = 0;
      outward.normalize();
      const towardCenter = center.clone().sub(target);
      towardCenter.y = 0;
      if (outward.dot(towardCenter) > 0) outward.negate();
      position.copy(target).addScaledVector(outward, radius * 0.04);
      position.y += radius * 0.016;
    }
    controls.minDistance = radius * 0.035;
    controls.maxDistance = radius * 2.5;
    camera.near = radius / 500;
    camera.far = radius * 20;
    camera.updateProjectionMatrix();
    defaultPose = { position, target };
    camera.position.copy(position);
    controls.target.copy(target);
    controls.update();
    updateFog();
  }

  function updateFog() {
    if (!theme) return;
    scene.fog = new THREE.Fog(new THREE.Color(theme.bg), radius * 2.2, radius * 5);
  }

  // --- public API ----------------------------------------------------------------------
  return {
    /** Download + parse the model. Rejects on failure; calling it again is the Retry. */
    load({ onProgress, onParsing } = {}) {
      return new Promise((resolve, reject) => {
        if (modelRoot) { scene.remove(modelRoot); modelRoot = null; }
        const draco = new DRACOLoader().setDecoderPath('vendor/addons/libs/draco/gltf/');
        const loader = new GLTFLoader().setDRACOLoader(draco);
        loader.load(
          config.modelUrl,
          (gltf) => {
            modelRoot = gltf.scene;
            scene.add(modelRoot);
            indexBuildings();
            findGround();
            Promise.resolve(loadUnityCampusRouting(modelRoot, buildingRoots, config.routesUrl))
              .then((exportedRouting) => {
                campusRouting = exportedRouting
                  ?? createCampusRouting(modelRoot, buildingRoots, getBuildingBounds);
                frameModel(modelRoot);
                if (theme) this.applyTheme(theme);
                draco.dispose();
                console.info('Clickable buildings:', [...buildingRoots.keys()]);
                console.info('Navigation:', exportedRouting ? 'Unity NavMesh routes' : 'GLB surface fallback');
                resolve({ buildings: buildingRoots.size });
              })
              .catch(() => {
                campusRouting = createCampusRouting(modelRoot, buildingRoots, getBuildingBounds);
                frameModel(modelRoot);
                draco.dispose();
                resolve({ buildings: buildingRoots.size });
              });
          },
          (event) => {
            onProgress?.(event.loaded, event.lengthComputable ? event.total : 0);
            if (event.lengthComputable && event.loaded >= event.total) onParsing?.();
          },
          (error) => { draco.dispose(); reject(error); },
        );
      });
    },

    /** tokens: {bg, hemi, sun, groundTint, select} from readSceneTokens() */
    applyTheme(tokens) {
      theme = tokens;
      hemi.intensity = tokens.hemi;
      sun.intensity = tokens.sun;
      selectColor = new THREE.Color(tokens.select);
      updateFog();
      if (ground) ground.material.color.copy(ground.userData.baseColor).multiply(new THREE.Color(tokens.groundTint));
      if (highlighted) setHighlight(highlighted);        // re-tint the selected building
      needsRender = true;
    },

    /** Select + show a building: highlight, pin, and glide the camera to it. */
    focusBuilding(objectName) {
      const root = buildingRoots.get(objectName);
      setHighlight(root ?? null);
      if (!root) { clearRoute(); pinAnchor = null; buildingFocused = false; needsRender = true; return false; }
      const routePoints = showRoute(root);
      const box = getBuildingBounds(root);
      const center = box.getCenter(new THREE.Vector3());
      const pinY = objectName === 'building_canteen' ? center.y : box.max.y;
      pinAnchor = new THREE.Vector3(center.x, pinY, center.z);

      if (routePoints) {
        const routeBounds = new THREE.Box3().setFromPoints(routePoints);
        const routeCenter = routeBounds.getCenter(new THREE.Vector3());
        const viewHeight = Math.max(1, canvas.clientHeight - inset.toBottom);
        const viewWidth = Math.max(1, canvas.clientWidth - inset.toLeft);
        // Slope from the view centre to 80% of the way to the edge of the uncovered part of the map.
        const slope = 0.8 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / canvas.clientHeight;
        const viewDirection = defaultPose.position.clone().sub(defaultPose.target).normalize();
        const routeDirection = routePoints[routePoints.length - 1].clone().sub(routePoints[0]).setY(0).normalize();
        const horizontal = Math.hypot(viewDirection.x, viewDirection.z);
        const ahead = -(viewDirection.x * routeDirection.x + viewDirection.z * routeDirection.z) / horizontal;
        // Look along the route on narrow screens, and wherever it runs sideways across the front view.
        if (canvas.clientWidth / canvas.clientHeight < 0.85 || ahead < 0.8) {
          viewDirection.set(-routeDirection.x * horizontal, viewDirection.y, -routeDirection.z * horizontal).normalize();
        }

        const forward = viewDirection.clone().negate();
        const screenRight = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        const screenUp = new THREE.Vector3().crossVectors(screenRight, forward).normalize();
        let distance = radius * 0.15;
        for (const point of routePoints) {
          const relative = point.clone().sub(routeCenter);
          distance = Math.max(
            distance,
            Math.abs(relative.dot(screenRight)) / (slope * viewWidth) - relative.dot(forward),
            Math.abs(relative.dot(screenUp)) / (slope * viewHeight) - relative.dot(forward),
          );
        }
        const offset = viewDirection.multiplyScalar(distance);
        buildingViewOffset.copy(offset);
        buildingFocused = true;
        moveCamera(routeCenter.clone().add(offset), routeCenter, MOVE_MS);
        return true;
      }

      const offset = buildingFocused
        ? camera.position.clone().sub(controls.target)
        : buildingViewOffset.clone();
      const maxDistance = radius * 0.7;
      if (offset.length() > maxDistance) offset.setLength(maxDistance);
      buildingViewOffset.copy(offset);
      buildingFocused = true;
      moveCamera(center.clone().add(offset), center, MOVE_MS);
      return true;
    },

    clearSelection() {
      setHighlight(null);
      clearRoute();
      pinAnchor = null;
      buildingFocused = false;
      needsRender = true;
    },

    resetView({ animate = true } = {}) {
      buildingFocused = false;
      if (defaultPose) moveCamera(defaultPose.position, defaultPose.target, animate ? MOVE_MS : 0);
    },

    clearRoute,

    /** Ease from a wider, higher view into the default view (after the loader fades). */
    playIntro() {
      if (!defaultPose) return;
      const from = defaultPose.position.clone().sub(defaultPose.target).multiplyScalar(1.4).add(defaultPose.target);
      from.y += radius * 0.25;
      camera.position.copy(from);
      controls.target.copy(defaultPose.target);
      moveCamera(defaultPose.position, defaultPose.target, INTRO_MS);
    },

    zoomBy(factor) {
      const offset = camera.position.clone().sub(controls.target);
      const distance = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(distance);
      moveCamera(controls.target.clone().add(offset), controls.target, ZOOM_MS);
    },

    /** Leave room for the info panel: {left} on wide screens, {bottom} on phones (pixels). */
    setInset({ left = 0, bottom = 0 } = {}) {
      inset.toLeft = left;
      inset.toBottom = bottom;
      needsRender = true;
    },

    get hasModel() { return Boolean(modelRoot); },
  };
}
