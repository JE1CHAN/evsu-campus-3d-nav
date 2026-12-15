import * as THREE from 'three';

const NODE_STEP = 0.25;
const MAX_SURFACE_GAP = 12;
const MAX_ENDPOINT_GAP = 16;
const ROUTE_LIFT = 0.45;
const NON_WALKABLE_NAME_RE = /(tree|palm|bamboo|pine|bush|foliage|plant|wall|fence|arch|gate|roof|canopy|lamp|pole|post|flag|bench|table)/i;

const quantize = (value) => Math.round(value / NODE_STEP) * NODE_STEP;

function pointKey(x, z) {
  return `${quantize(x)},${quantize(z)}`;
}

function closestBuildingEdge(point, box) {
  let x = THREE.MathUtils.clamp(point.x, box.min.x, box.max.x);
  let z = THREE.MathUtils.clamp(point.z, box.min.z, box.max.z);

  if (x === point.x && z === point.z) {
    const edges = [
      new THREE.Vector2(box.min.x, z),
      new THREE.Vector2(box.max.x, z),
      new THREE.Vector2(x, box.min.z),
      new THREE.Vector2(x, box.max.z),
    ];
    edges.sort((a, b) =>
      a.distanceToSquared(new THREE.Vector2(point.x, point.z)) -
      b.distanceToSquared(new THREE.Vector2(point.x, point.z))
    );
    [x, z] = edges[0].toArray();
  }

  return {
    point: new THREE.Vector2(x, z),
    distance: Math.hypot(point.x - x, point.z - z),
  };
}

function findShortestPaths(startKey, neighbors) {
  const distances = new Map([[startKey, 0]]);
  const previous = new Map();
  const remaining = new Set(neighbors.keys());

  while (remaining.size) {
    let current = null;
    let currentDistance = Infinity;
    for (const key of remaining) {
      const distance = distances.get(key);
      if (distance !== undefined && distance < currentDistance) {
        current = key;
        currentDistance = distance;
      }
    }
    if (current === null) break;

    remaining.delete(current);
    for (const [next, cost] of neighbors.get(current)) {
      const distance = currentDistance + cost;
      if (distance < (distances.get(next) ?? Infinity)) {
        distances.set(next, distance);
        previous.set(next, current);
      }
    }
  }

  return { distances, previous };
}

/** Build a walkable-surface graph from the flat, non-building meshes in the model. */
export function createCampusRouting(modelRoot, buildingRoots, getBuildingBounds) {
  const buildingRootSet = new Set(buildingRoots.values());
  const points = new Map();
  const edges = [];

  function addPoint(worldPoint, faceY) {
    const key = pointKey(worldPoint.x, worldPoint.z);
    let point = points.get(key);
    if (!point) {
      point = {
        key,
        x: quantize(worldPoint.x),
        z: quantize(worldPoint.z),
        y: faceY,
      };
      points.set(key, point);
    } else {
      point.y = Math.max(point.y, faceY);
    }
    return key;
  }

  function addEdge(a, b, neighbors) {
    if (a === b) return;
    const start = points.get(a);
    const end = points.get(b);
    const cost = Math.hypot(start.x - end.x, start.z - end.z);
    if (!cost) return;
    neighbors.get(a).set(b, cost);
    neighbors.get(b).set(a, cost);
  }

  modelRoot.traverse((mesh) => {
    if (!mesh.isMesh || mesh.name === '_GroundMap') return;
    for (let parent = mesh; parent && parent !== modelRoot; parent = parent.parent) {
      if (buildingRootSet.has(parent)) return;
    }

    const box = new THREE.Box3().setFromObject(mesh);
    const size = box.getSize(new THREE.Vector3());
    if (size.y > 1.2 || size.x * size.z < 6) return;

    const positions = mesh.geometry.attributes.position;
    const indices = mesh.geometry.index;
    if (!positions) return;

    const vertexCount = indices ? indices.count : positions.count;
    const faceVertices = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

    for (let i = 0; i + 2 < vertexCount; i += 3) {
      const ids = [
        indices ? indices.getX(i) : i,
        indices ? indices.getX(i + 1) : i + 1,
        indices ? indices.getX(i + 2) : i + 2,
      ];
      const vertices = ids.map((id, index) =>
        faceVertices[index].fromBufferAttribute(positions, id).applyMatrix4(mesh.matrixWorld)
      );
      const minY = Math.min(...vertices.map((vertex) => vertex.y));
      const maxY = Math.max(...vertices.map((vertex) => vertex.y));
      if (maxY - minY > 0.6) continue;

      const area = Math.abs(
        (vertices[1].x - vertices[0].x) * (vertices[2].z - vertices[0].z) -
        (vertices[2].x - vertices[0].x) * (vertices[1].z - vertices[0].z)
      );
      if (area < 0.01) continue;

      const faceY = (vertices[0].y + vertices[1].y + vertices[2].y) / 3;
      const keys = vertices.map((vertex) => addPoint(vertex, faceY));
      if (keys.some((key) => key === null)) continue;
      edges.push([keys[0], keys[1]], [keys[1], keys[2]], [keys[2], keys[0]]);
    }
  });

  if (!points.size) return null;

  const neighbors = new Map([...points.keys()].map((key) => [key, new Map()]));
  for (const [a, b] of edges) addEdge(a, b, neighbors);

  const cells = new Map();
  for (const point of points.values()) {
    const cell = `${Math.floor(point.x / MAX_SURFACE_GAP)},${Math.floor(point.z / MAX_SURFACE_GAP)}`;
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(point);
  }

  for (const point of points.values()) {
    const cellX = Math.floor(point.x / MAX_SURFACE_GAP);
    const cellZ = Math.floor(point.z / MAX_SURFACE_GAP);
    for (let x = cellX - 1; x <= cellX + 1; x++) {
      for (let z = cellZ - 1; z <= cellZ + 1; z++) {
        for (const candidate of cells.get(`${x},${z}`) ?? []) {
          if (candidate.key <= point.key) continue;
          const gap = Math.hypot(point.x - candidate.x, point.z - candidate.z);
          if (gap > MAX_SURFACE_GAP || Math.abs(point.y - candidate.y) > 1.2) continue;
          addEdge(point.key, candidate.key, neighbors);
        }
      }
    }
  }

  const entrance = modelRoot.getObjectByName('entrance');
  if (!entrance) return null;

  const entranceBounds = new THREE.Box3().setFromObject(entrance);
  const entrancePoint = entranceBounds.getCenter(new THREE.Vector3());
  let start = null;
  for (const point of points.values()) {
    const distance = Math.hypot(entrancePoint.x - point.x, entrancePoint.z - point.z);
    if (!start || distance < start.distance) start = { key: point.key, distance };
  }
  if (!start || start.distance > MAX_ENDPOINT_GAP) return null;

  const { distances, previous } = findShortestPaths(start.key, neighbors);

  return {
    pathTo(buildingRoot) {
      const buildingBox = getBuildingBounds
        ? getBuildingBounds(buildingRoot)
        : new THREE.Box3().setFromObject(buildingRoot);
      let destination = null;

      for (const point of points.values()) {
        const distanceFromStart = distances.get(point.key);
        if (distanceFromStart === undefined) continue;
        const edge = closestBuildingEdge(point, buildingBox);
        if (edge.distance > MAX_ENDPOINT_GAP) continue;
        const total = distanceFromStart + edge.distance;
        if (!destination || total < destination.total) {
          destination = { key: point.key, edge: edge.point, total };
        }
      }
      if (!destination) return null;

      const pathKeys = [];
      for (let key = destination.key; key; key = previous.get(key)) pathKeys.push(key);
      pathKeys.reverse();

      const path = [new THREE.Vector3(entrancePoint.x, 0, entrancePoint.z)];
      for (const key of pathKeys) {
        const point = points.get(key);
        path.push(new THREE.Vector3(point.x, point.y + ROUTE_LIFT, point.z));
      }
      const destinationPoint = points.get(destination.key);
      path.push(new THREE.Vector3(destination.edge.x, destinationPoint.y + ROUTE_LIFT, destination.edge.y));
      path[0].y = points.get(start.key).y + ROUTE_LIFT;
      return path;
    },
  };
}

function fitRouteTransform(landmarks, buildingRoots, entranceUnity, modelRoot) {
  const pairs = [];
  for (const landmark of landmarks ?? []) {
    const webRoot = buildingRoots.get(landmark.webObjectName);
    if (!webRoot || !landmark.unityPosition) continue;
    const bounds = new THREE.Box3().setFromObject(webRoot);
    const center = bounds.getCenter(new THREE.Vector3());
    pairs.push({
      ux: Number(landmark.unityPosition.x),
      uz: Number(landmark.unityPosition.z),
      wx: center.x,
      wz: center.z,
    });
  }

  const webEntrance = modelRoot.getObjectByName('entrance');
  if (webEntrance && entranceUnity) {
    const entranceCenter = new THREE.Box3().setFromObject(webEntrance).getCenter(new THREE.Vector3());
    pairs.push({
      ux: Number(entranceUnity.x),
      uz: Number(entranceUnity.z),
      wx: entranceCenter.x,
      wz: entranceCenter.z,
    });
  }

  if (pairs.length < 3) return null;

  const n = pairs.length;
  let meanUx = 0;
  let meanUz = 0;
  let meanWx = 0;
  let meanWz = 0;
  for (const p of pairs) {
    meanUx += p.ux;
    meanUz += p.uz;
    meanWx += p.wx;
    meanWz += p.wz;
  }
  meanUx /= n;
  meanUz /= n;
  meanWx /= n;
  meanWz /= n;

  let sUU = 0;
  let aPos = 0;
  let bPos = 0;
  let aNeg = 0;
  let bNeg = 0;

  for (const p of pairs) {
    const dux = p.ux - meanUx;
    const duz = p.uz - meanUz;
    const dwx = p.wx - meanWx;
    const dwz = p.wz - meanWz;

    sUU += dux * dux + duz * duz;
    aPos += dux * dwx + duz * dwz;
    bPos += dux * dwz - duz * dwx;
    aNeg += dux * dwx - duz * dwz;
    bNeg += dux * dwz + duz * dwx;
  }

  if (sUU < 1e-8) return null;

  const useReflection = (aNeg * aNeg + bNeg * bNeg) > (aPos * aPos + bPos * bPos);
  if (useReflection) {
    const a = aNeg / sUU;
    const b = bNeg / sUU;
    const tx = meanWx - (a * meanUx + b * meanUz);
    const tz = meanWz - (b * meanUx - a * meanUz);
    return (point) => new THREE.Vector2(
      a * point.x + b * point.z + tx,
      b * point.x - a * point.z + tz,
    );
  }

  const a = aPos / sUU;
  const b = bPos / sUU;
  const tx = meanWx - (a * meanUx - b * meanUz);
  const tz = meanWz - (b * meanUx + a * meanUz);
  return (point) => new THREE.Vector2(
    a * point.x - b * point.z + tx,
    b * point.x + a * point.z + tz,
  );
}

export async function loadUnityCampusRouting(modelRoot, buildingRoots, routesUrl) {
  let payload;
  try {
    const response = await fetch(routesUrl, { cache: 'no-store' });
    if (!response.ok) return null;
    payload = await response.json();
  } catch {
    return null;
  }

  if (!Array.isArray(payload?.routes) || !payload.routes.length) return null;
  const transform = fitRouteTransform(payload.landmarks, buildingRoots, payload.entrance, modelRoot);
  if (!transform) return null;

  const buildingSet = new Set(buildingRoots.values());
  const meshHeightCache = new WeakMap();
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDirection = new THREE.Vector3(0, -1, 0);
  const normalMatrix = new THREE.Matrix3();
  const worldNormal = new THREE.Vector3();

  function isWalkableGroundMesh(mesh) {
    if (meshHeightCache.has(mesh)) return meshHeightCache.get(mesh);
    if (NON_WALKABLE_NAME_RE.test(mesh.name || '')) {
      meshHeightCache.set(mesh, false);
      return false;
    }
    const box = new THREE.Box3().setFromObject(mesh);
    const height = box.max.y - box.min.y;
    const area = (box.max.x - box.min.x) * (box.max.z - box.min.z);
    const valid = (height <= 2.0 && area >= 4.0) || area >= 400.0;
    meshHeightCache.set(mesh, valid);
    return valid;
  }

  function surfaceHeight(x, z) {
    rayOrigin.set(x, 1000, z);
    raycaster.set(rayOrigin, rayDirection);
    raycaster.far = 2000;
    const hits = raycaster.intersectObject(modelRoot, true);
    for (const hit of hits) {
      let insideBuilding = false;
      for (let node = hit.object; node; node = node.parent) {
        if (buildingSet.has(node)) { insideBuilding = true; break; }
        if (node === modelRoot) break;
      }
      if (insideBuilding || !isWalkableGroundMesh(hit.object)) continue;

      if (hit.face) {
        normalMatrix.getNormalMatrix(hit.object.matrixWorld);
        worldNormal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
        if (worldNormal.y < 0.7) continue;
      }

      return hit.point.y + ROUTE_LIFT;
    }
    return ROUTE_LIFT;
  }

  const routes = new Map();
  for (const route of payload.routes) {
    if (!Array.isArray(route.corners) || route.corners.length < 2) continue;
    const webName = route.webObjectName ?? route.buildingObjectName;
    if (!webName || !buildingRoots.has(webName)) continue;

    const projected = route.corners.map((corner) =>
      transform({ x: Number(corner.x), z: Number(corner.z) })
    );

    const points = [];
    for (let i = 0; i < projected.length; i++) {
      const current = projected[i];
      if (i > 0) {
        const prev = projected[i - 1];
        const segLen = Math.hypot(current.x - prev.x, current.y - prev.y);
        const steps = Math.max(1, Math.ceil(segLen / 3.0));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const ix = prev.x + (current.x - prev.x) * t;
          const iz = prev.y + (current.y - prev.y) * t;
          points.push(new THREE.Vector3(ix, surfaceHeight(ix, iz), iz));
        }
      }
      points.push(new THREE.Vector3(current.x, surfaceHeight(current.x, current.y), current.y));
    }

    routes.set(webName, points);
  }

  if (!routes.size) return null;
  return { pathTo: (buildingRoot) => routes.get(buildingRoot.name) ?? null };
}
 