/**
 * The footprints of every fixed collider in an area of the live Rapier
 * world, for the Autopilot / Summon planner (lib/autopilotPlan.ts).
 *
 * QA found Autopilot nosed into the Fence Station train platform: the
 * planner only knew a hand-made list of solids. Reading the real colliders
 * means anything any builder adds (platforms, rail buffers, docks, RV Town,
 * Mudfest, the army base...) is planned round automatically.
 *
 * Kept out: the ground (heightfields), moving things (dynamic and kinematic
 * bodies: the car itself, people, animals), sensors, flat pads a car drives
 * over (top under 35 cm above the ground), things overhead (bottom above
 * 2.2 m), huge flat slabs, and the Bucky's lots (the planner already knows
 * every pump, charger and wall there exactly).
 */
import type { useRapier } from "@react-three/rapier";
import { heightAt } from "../lib/terrain";
import { BUCKYS_SITES } from "../lib/buckys";
import type { Circle, Rect, WorldSolids } from "../lib/autopilotPlan";

type RapierCtx = ReturnType<typeof useRapier>;
type Rapier = RapierCtx["rapier"];
type World = RapierCtx["world"];
type Collider = Parameters<Parameters<World["forEachCollider"]>[0]>[0];

/** Small things become circles (fast to check); big ones rectangles. */
const CIRCLE_BELOW = 1.4;

const corner = new Float64Array(3);
function rotate(q: { x: number; y: number; z: number; w: number }, x: number, y: number, z: number) {
  // v' = v + 2w(q x v) + 2 q x (q x v)
  const tx = 2 * (q.y * z - q.z * y),
    ty = 2 * (q.z * x - q.x * z),
    tz = 2 * (q.x * y - q.y * x);
  corner[0] = x + q.w * tx + (q.y * tz - q.z * ty);
  corner[1] = y + q.w * ty + (q.z * tx - q.x * tz);
  corner[2] = z + q.w * tz + (q.x * ty - q.y * tx);
  return corner;
}

/** The world-space box round a collider, or null for shapes it skips. */
function boundsOf(c: Collider, rapier: Rapier) {
  const type = c.shapeType();
  const S = rapier.ShapeType;
  if (type === S.HeightField) return null;
  const t = c.translation(),
    q = c.rotation();
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const add = (x: number, y: number, z: number) => {
    const p = rotate(q, x, y, z);
    box.minX = Math.min(box.minX, t.x + p[0]);
    box.maxX = Math.max(box.maxX, t.x + p[0]);
    box.minY = Math.min(box.minY, t.y + p[1]);
    box.maxY = Math.max(box.maxY, t.y + p[1]);
    box.minZ = Math.min(box.minZ, t.z + p[2]);
    box.maxZ = Math.max(box.maxZ, t.z + p[2]);
  };
  const corners = (hx: number, hy: number, hz: number) => {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) add(sx * hx, sy * hy, sz * hz);
  };
  if (type === S.Cuboid || type === S.RoundCuboid) {
    const h = c.halfExtents();
    corners(h.x, h.y, h.z);
  } else if (type === S.Ball) {
    const r = c.radius();
    corners(r, r, r);
  } else if (type === S.Cylinder || type === S.Cone || type === S.Capsule || type === S.RoundCylinder) {
    const r = c.radius(),
      hh = c.halfHeight() + (type === S.Capsule ? r : 0);
    corners(r, hh, r);
  } else if (type === S.ConvexPolyhedron || type === S.TriMesh || type === S.RoundConvexPolyhedron) {
    const v = c.vertices();
    if (!v || v.length > 30000) return null;
    for (let i = 0; i < v.length; i += 3) add(v[i], v[i + 1], v[i + 2]);
  } else return null;
  return box;
}

/** A cuboid's footprint on the ground: middle, half sizes, and its turn. */
function footprint(c: Collider, rapier: Rapier) {
  const type = c.shapeType();
  if (type !== rapier.ShapeType.Cuboid && type !== rapier.ShapeType.RoundCuboid) return null;
  const q = c.rotation();
  // Only turned about the vertical (anything else: keep the plain box).
  if (Math.abs(q.x) > 0.05 || Math.abs(q.z) > 0.05) return null;
  const yaw = 2 * Math.atan2(q.y, q.w);
  const h = c.halfExtents();
  const t = c.translation();
  const quarter = Math.abs(Math.sin(2 * yaw)) < 0.03;
  return { x: t.x, z: t.z, hx: h.x, hz: h.z, yaw, square: quarter };
}

/** Overlapping circles over a turned box (no gaps between them). */
function coverWithCircles(f: { x: number; z: number; hx: number; hz: number; yaw: number }, out: Circle[]) {
  const step = Math.min(3, Math.max(0.5, Math.min(f.hx, f.hz) * 2));
  const nx = Math.max(1, Math.ceil((f.hx * 2) / step)),
    nz = Math.max(1, Math.ceil((f.hz * 2) / step));
  const sx = (f.hx * 2) / nx,
    sz = (f.hz * 2) / nz;
  const r = Math.hypot(sx, sz) / 2;
  const c = Math.cos(f.yaw),
    sn = Math.sin(f.yaw);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const lx = -f.hx + (i + 0.5) * sx,
        lz = -f.hz + (j + 0.5) * sz;
      out.push({ x: f.x + lx * c + lz * sn, z: f.z - lx * sn + lz * c, r });
    }
}

const nearBuckys = (x: number, z: number) => BUCKYS_SITES.some((s) => Math.hypot(x - s.x, z - s.z) < 60);

export function worldSolidsIn(world: World, rapier: Rapier, area: Rect): WorldSolids {
  const circles: Circle[] = [];
  const rects: Rect[] = [];
  const center = { x: (area.minX + area.maxX) / 2, y: 0, z: (area.minZ + area.maxZ) / 2 };
  const half = { x: (area.maxX - area.minX) / 2, y: 2000, z: (area.maxZ - area.minZ) / 2 };
  world.collidersWithAabbIntersectingAabb(center, half, (c: Collider) => {
    try {
      if (c.isSensor()) return true;
      const body = c.parent();
      if (body && !body.isFixed()) return true;
      // Ramps and tracks you drive onto (Hank's Stunt Park) are not walls.
      if ((body?.userData as { driveOver?: boolean } | undefined)?.driveOver) return true;
      const b = boundsOf(c, rapier);
      if (!b) return true;
      const w = b.maxX - b.minX,
        d = b.maxZ - b.minZ;
      if (w > 150 || d > 150) return true;
      const cx = (b.minX + b.maxX) / 2,
        cz = (b.minZ + b.maxZ) / 2;
      if (nearBuckys(cx, cz)) return true;
      const ground = heightAt(cx, cz);
      // Drive-over pads and overhead signs are not in the way.
      if (b.maxY < ground + 0.35 || b.minY > ground + 2.2) return true;
      if (w / 2 < CIRCLE_BELOW && d / 2 < CIRCLE_BELOW) {
        circles.push({ x: cx, z: cz, r: Math.hypot(w, d) / 2 });
        return true;
      }
      const box = footprint(c, rapier);
      // Square to the world: its box is exact. Turned: its box would swell
      // (a fence at 45 degrees would block a whole road), so cover its real
      // footprint with overlapping circles instead.
      if (!box || box.square) rects.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ });
      else coverWithCircles(box, circles);
    } catch {
      // A collider being removed this frame: skip it.
    }
    return true;
  });
  return { circles, rects };
}
