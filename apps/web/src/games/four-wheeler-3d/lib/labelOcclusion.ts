import * as THREE from "three";

/**
 * Cheap, exact occlusion for a drei `<Html occlude>` label.
 *
 * `<Html occlude>` hides a label when anything in the scene sits between the
 * camera and it. It finds out by raycasting the WHOLE scene, every frame, with
 * no far limit: every terrain chunk, tree, grass blade and building along the
 * line of sight past the label gets its triangles tested. With the shirt text
 * on the rider that was about a third of the main thread while driving
 * (perf audit 2026-12, trace of the town drive).
 *
 * The answer only needs one thing: is there any hit nearer than the label?
 * So this runs the same raycast, over the same objects, with the far limit
 * set to the label's distance, and stops at the first hit:
 *  - an object whose bounds (sphere, then box in its own space) cannot reach
 *    the short camera-to-label segment is skipped: none of its triangles,
 *    points or lines can be hit there;
 *  - a big plain mesh (the stunt park ramps, the quad's body, the rider)
 *    tests only the triangles near that segment, found through a grid it
 *    builds once, with exactly three's own triangle test;
 *  - everything else raycasts as before.
 * The label is hidden on exactly the same frames as before.
 *
 * Use: give `<Html occlude={[{ current: labelOccluder(marker) }]}>` and put
 * `marker` (an empty group) at the label's position. drei raycasts the
 * occluder object only; its raycast answers for the whole scene.
 */

const labelPos = new THREE.Vector3();
const sphere = new THREE.Sphere();
const toCenter = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const localRay = new THREE.Ray();
const entry = new THREE.Vector3();
const scratch: THREE.Intersection[] = [];
const segA = new THREE.Vector3();
const segB = new THREE.Vector3();
const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vC = new THREE.Vector3();
const hitLocal = new THREE.Vector3();
const hitWorld = new THREE.Vector3();
// The stock raycasts this file knows the rules of. An object with any other
// raycast (troika text, a custom one) is simply asked, as before.
const noRaycast = THREE.Object3D.prototype.raycast;
const meshRaycast = THREE.Mesh.prototype.raycast;
const instancedRaycast = THREE.InstancedMesh.prototype.raycast;
const skinnedRaycast = THREE.SkinnedMesh.prototype.raycast;
const pointsRaycast = THREE.Points.prototype.raycast;
const lineRaycast = THREE.Line.prototype.raycast;

/**
 * True when a plain mesh's geometry box cannot be reached before `far`: the
 * ray enters the box (in the mesh's own space) farther away than that, or
 * never. Every triangle lies inside the box, so no hit can be nearer.
 */
const padded = new THREE.Box3();
function boxBeyond(
  object: THREE.Object3D & { geometry: THREE.BufferGeometry },
  ray: THREE.Ray,
  far: number,
  /** Points and lines hit within a threshold of their vertices, in local units. */
  margin = 0,
): boolean {
  const geometry = object.geometry;
  if (!geometry) return false;
  if (geometry.boundingBox === null) geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty() || object.matrixWorld.determinant() === 0) return false;
  // The mesh's own local ray, computed the way Mesh.raycast does.
  inverse.copy(object.matrixWorld).invert();
  localRay.copy(ray).applyMatrix4(inverse);
  const reach = margin > 0 ? padded.copy(box).expandByScalar(margin) : box;
  // Ray.intersectBox gives the exit point when the ray starts inside: there
  // the box can be hit right away.
  if (reach.containsPoint(localRay.origin)) return false;
  if (localRay.intersectBox(reach, entry) === null) return true;
  entry.applyMatrix4(object.matrixWorld);
  return entry.distanceTo(ray.origin) > far;
}

/**
 * A grid over one geometry's triangles, in its own space: for each cell, the
 * triangles whose box touches it. Built once per geometry (and again if its
 * positions or index change).
 */
type TriangleGrid = {
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  index: THREE.BufferAttribute | null;
  positionVersion: number;
  indexVersion: number;
  min: THREE.Vector3;
  size: number;
  n: [number, number, number];
  /** Cell c holds triangles list[start[c] .. start[c + 1]), each as its first index i. */
  start: Uint32Array;
  list: Uint32Array;
  /** Per-triangle stamp, so a triangle in several cells is tested once per query. */
  seen: Uint32Array;
  stamp: number;
};

/** Meshes with fewer triangles than this just use three's own loop. */
const GRID_MIN_TRIANGLES = 600;
const grids = new WeakMap<THREE.BufferGeometry, TriangleGrid | null>();

function versionOf(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number {
  return (attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? (attribute as THREE.InterleavedBufferAttribute).data.version
    : (attribute as THREE.BufferAttribute).version;
}

function gridFor(geometry: THREE.BufferGeometry): TriangleGrid | null {
  const position = geometry.attributes.position;
  if (!position) return null;
  const index = geometry.index;
  const cached = grids.get(geometry);
  if (
    cached !== undefined &&
    (cached === null ||
      (cached.position === position &&
        cached.index === index &&
        cached.positionVersion === versionOf(position) &&
        cached.indexVersion === (index ? index.version : -1)))
  )
    return cached;
  const count = index ? index.count : position.count;
  const triangles = Math.floor(count / 3);
  if (triangles < GRID_MIN_TRIANGLES) {
    grids.set(geometry, null);
    return null;
  }
  const at = (i: number) => (index ? index.getX(i) : i);
  // Triangle boxes, and the box of them all.
  const boxes = new Float32Array(triangles * 6);
  const min = new THREE.Vector3(Infinity, Infinity, Infinity),
    max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (let t = 0; t < triangles; t++) {
    vA.fromBufferAttribute(position, at(t * 3));
    vB.fromBufferAttribute(position, at(t * 3 + 1));
    vC.fromBufferAttribute(position, at(t * 3 + 2));
    const o = t * 6;
    boxes[o] = Math.min(vA.x, vB.x, vC.x);
    boxes[o + 1] = Math.min(vA.y, vB.y, vC.y);
    boxes[o + 2] = Math.min(vA.z, vB.z, vC.z);
    boxes[o + 3] = Math.max(vA.x, vB.x, vC.x);
    boxes[o + 4] = Math.max(vA.y, vB.y, vC.y);
    boxes[o + 5] = Math.max(vA.z, vB.z, vC.z);
    min.min(vA).min(vB).min(vC);
    max.max(vA).max(vB).max(vC);
  }
  if (![min.x, min.y, min.z, max.x, max.y, max.z].every(Number.isFinite)) {
    grids.set(geometry, null);
    return null;
  }
  const extent = max.clone().sub(min);
  const longest = Math.max(extent.x, extent.y, extent.z, 1e-6);
  const floor = longest / 64;
  // About one triangle per cell, with no axis cut finer than it is long.
  let size = Math.cbrt(
    (Math.max(extent.x, floor) * Math.max(extent.y, floor) * Math.max(extent.z, floor)) / triangles,
  );
  const cells = (s: number) =>
    [extent.x, extent.y, extent.z].map((e) => Math.max(1, Math.ceil(e / s))) as [number, number, number];
  let n = cells(size);
  while (n[0] * n[1] * n[2] > Math.min(262144, triangles * 4)) {
    size *= 1.25;
    n = cells(size);
  }
  // A whisker of padding so a hit on a cell wall is never missed.
  const pad = size * 1e-4;
  const cellRange = (lo: number, hi: number, axis: 0 | 1 | 2, origin: number) => [
    Math.max(0, Math.min(n[axis] - 1, Math.floor((lo - pad - origin) / size))),
    Math.max(0, Math.min(n[axis] - 1, Math.floor((hi + pad - origin) / size))),
  ];
  const total = n[0] * n[1] * n[2];
  const counts = new Uint32Array(total + 1);
  const visit = (t: number, add: (cell: number) => void) => {
    const o = t * 6;
    const [x0, x1] = cellRange(boxes[o], boxes[o + 3], 0, min.x);
    const [y0, y1] = cellRange(boxes[o + 1], boxes[o + 4], 1, min.y);
    const [z0, z1] = cellRange(boxes[o + 2], boxes[o + 5], 2, min.z);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) add((x * n[1] + y) * n[2] + z);
  };
  for (let t = 0; t < triangles; t++) visit(t, (c) => counts[c + 1]++);
  for (let c = 0; c < total; c++) counts[c + 1] += counts[c];
  const fill = counts.slice(0, total);
  const list = new Uint32Array(counts[total]);
  for (let t = 0; t < triangles; t++) visit(t, (c) => (list[fill[c]++] = t * 3));
  const grid: TriangleGrid = {
    position,
    index,
    positionVersion: versionOf(position),
    indexVersion: index ? index.version : -1,
    min,
    size,
    n,
    start: counts,
    list,
    seen: new Uint32Array(triangles),
    stamp: 0,
  };
  grids.set(geometry, grid);
  return grid;
}

/**
 * True when the camera-to-label ray hits one of a plain mesh's triangles
 * between near and far. The triangles tested are the ones in the grid cells
 * along that piece of the ray, each with the very test Mesh.raycast uses
 * (same side rules, same world distance check, same draw range).
 * `null` when the grid does not apply and three should raycast instead.
 */
function gridHit(mesh: THREE.Mesh, raycaster: THREE.Raycaster): boolean | null {
  const material = mesh.material as THREE.Material;
  const geometry = mesh.geometry;
  if (
    Array.isArray(mesh.material) ||
    (mesh as { isBatchedMesh?: boolean }).isBatchedMesh ||
    (geometry.morphAttributes.position && mesh.morphTargetInfluences)
  )
    return null;
  const grid = gridFor(geometry);
  if (!grid || mesh.matrixWorld.determinant() === 0) return null;
  const { ray, near, far } = raycaster;
  // The mesh's own local ray, computed the way Mesh.raycast does.
  inverse.copy(mesh.matrixWorld).invert();
  localRay.copy(ray).applyMatrix4(inverse);
  segA.copy(ray.origin).addScaledVector(ray.direction, near).applyMatrix4(inverse);
  segB.copy(ray.origin).addScaledVector(ray.direction, far).applyMatrix4(inverse);
  const pad = grid.size * 1e-4;
  const range = (a: number, b: number, axis: 0 | 1 | 2, origin: number) => [
    Math.max(0, Math.floor((Math.min(a, b) - pad - origin) / grid.size)),
    Math.min(grid.n[axis] - 1, Math.floor((Math.max(a, b) + pad - origin) / grid.size)),
  ];
  const [x0, x1] = range(segA.x, segB.x, 0, grid.min.x);
  const [y0, y1] = range(segA.y, segB.y, 1, grid.min.y);
  const [z0, z1] = range(segA.z, segB.z, 2, grid.min.z);
  const count = grid.index ? grid.index.count : grid.position.count;
  const first = Math.max(0, geometry.drawRange.start);
  const end = Math.min(count, geometry.drawRange.start + geometry.drawRange.count);
  // A draw range that starts mid-triangle reads other triplets than the grid.
  if (first % 3 !== 0) return null;
  if (++grid.stamp === 0xffffffff) {
    grid.seen.fill(0);
    grid.stamp = 1;
  }
  const back = material.side === THREE.BackSide,
    front = material.side === THREE.FrontSide;
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) {
        const c = (x * grid.n[1] + y) * grid.n[2] + z;
        for (let k = grid.start[c]; k < grid.start[c + 1]; k++) {
          const i = grid.list[k];
          if (i < first || i >= end || grid.seen[i / 3] === grid.stamp) continue;
          grid.seen[i / 3] = grid.stamp;
          mesh.getVertexPosition(grid.index ? grid.index.getX(i) : i, vA);
          mesh.getVertexPosition(grid.index ? grid.index.getX(i + 1) : i + 1, vB);
          mesh.getVertexPosition(grid.index ? grid.index.getX(i + 2) : i + 2, vC);
          const point = back
            ? localRay.intersectTriangle(vC, vB, vA, true, hitLocal)
            : localRay.intersectTriangle(vA, vB, vC, front, hitLocal);
          if (point === null) continue;
          hitWorld.copy(hitLocal).applyMatrix4(mesh.matrixWorld);
          const distance = ray.origin.distanceTo(hitWorld);
          if (distance >= near && distance <= far) return true;
        }
      }
  return false;
}

type Sized = THREE.Object3D & {
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  boundingSphere: THREE.Sphere | null;
  computeBoundingSphere: () => void;
};

/** True when a bounding sphere (world) cannot touch the ray between near and far. */
function missesSegment(ray: THREE.Ray, near: number, far: number, s: THREE.Sphere): boolean {
  toCenter.subVectors(s.center, ray.origin);
  const along = Math.min(far, Math.max(near, toCenter.dot(ray.direction)));
  const dx = toCenter.x - ray.direction.x * along,
    dy = toCenter.y - ray.direction.y * along,
    dz = toCenter.z - ray.direction.z * along;
  return dx * dx + dy * dy + dz * dz > s.radius * s.radius;
}

/**
 * True when anything under `root` is hit by `raycaster` no farther than
 * `maxDistance`. Visits objects exactly like `raycaster.intersectObject(root,
 * true)` does (layers, and a raycast that returns false stops its children),
 * but stops at the first hit.
 */
export function hitWithin(
  root: THREE.Object3D,
  raycaster: THREE.Raycaster,
  maxDistance: number,
): boolean {
  const savedFar = raycaster.far;
  raycaster.far = Math.min(savedFar, maxDistance);
  const { ray, near, far } = raycaster;
  const stack: THREE.Object3D[] = [root];
  let hit = false;
  try {
    while (stack.length && !hit) {
      const object = stack.pop()!;
      let propagate = true;
      if (object.layers.test(raycaster.layers)) {
        const sized = object as Sized;
        // These raycast every instance (or skin the mesh) before their own
        // far check; their bounding sphere tells first if that can matter.
        let skip = false;
        let decided: boolean | null = null;
        if (object.raycast === noRaycast) {
          // A plain group: nothing of its own to hit.
          skip = true;
        } else if (object.raycast === instancedRaycast || object.raycast === skinnedRaycast) {
          if (sized.boundingSphere === null) sized.computeBoundingSphere();
          sphere.copy(sized.boundingSphere!).applyMatrix4(object.matrixWorld);
          skip = missesSegment(ray, near, far, sphere);
        } else if (object.raycast === meshRaycast && (object as THREE.Mesh).material !== undefined) {
          // Most meshes are nowhere near the short camera-to-label segment:
          // their bounding sphere says so cheaply. A big one (a terrain
          // chunk) often holds the camera inside that sphere, where three's
          // own far check gives up; its box in its own space settles it.
          const geometry = (object as THREE.Mesh).geometry;
          if (geometry) {
            if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
            sphere.copy(geometry.boundingSphere!).applyMatrix4(object.matrixWorld);
            skip = missesSegment(ray, near, far, sphere) || boxBeyond(object as THREE.Mesh, ray, far);
            if (!skip) decided = gridHit(object as THREE.Mesh, raycaster);
          }
        } else if (object.raycast === pointsRaycast || object.raycast === lineRaycast) {
          // The stars: a sphere around the camera, all of them far past the label.
          const points = object.raycast === pointsRaycast;
          const threshold = points ? raycaster.params.Points.threshold : raycaster.params.Line.threshold;
          const margin = threshold / ((object.scale.x + object.scale.y + object.scale.z) / 3);
          skip = Number.isFinite(margin) && margin >= 0 && boxBeyond(object as THREE.Points, ray, far, margin);
        }
        if (decided !== null) {
          hit = decided;
          if (!hit) {
            const children = object.children;
            for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
          }
          continue;
        }
        if (skip) {
          const children = object.children;
          for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
          continue;
        }
        scratch.length = 0;
        const result = (object.raycast as (r: THREE.Raycaster, i: THREE.Intersection[]) => unknown)(raycaster, scratch);
        if (result === false) propagate = false;
        for (let i = 0; i < scratch.length; i++)
          if (scratch[i].distance <= far) {
            hit = true;
            break;
          }
        scratch.length = 0;
      }
      if (propagate && !hit) {
        const children = object.children;
        for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
      }
    }
  } finally {
    raycaster.far = savedFar;
  }
  return hit;
}

/** The scene a marker lives in: the top of its parent chain. */
function rootOf(object: THREE.Object3D): THREE.Object3D {
  let top = object;
  while (top.parent) top = top.parent;
  return top;
}

/**
 * The stand-in object for drei's `occlude` list. Its raycast reports one hit,
 * nearer than the label, when the real scene hides the label, and nothing
 * otherwise; drei then shows or hides the label just as it did.
 */
export function labelOccluder(marker: { current: THREE.Object3D | null }): THREE.Object3D {
  const occluder = new THREE.Object3D();
  occluder.name = "label-occluder";
  occluder.raycast = (raycaster, intersects) => {
    const at = marker.current;
    if (!at) return;
    at.updateWorldMatrix(true, false);
    labelPos.setFromMatrixPosition(at.matrixWorld);
    const distance = labelPos.distanceTo(raycaster.ray.origin);
    if (hitWithin(rootOf(at), raycaster, distance))
      intersects.push({ distance: distance * 0.5, point: labelPos.clone(), object: occluder });
  };
  return occluder;
}
