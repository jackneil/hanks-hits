import * as THREE from "three";
import { Kit, type Solid, type V3 } from "./kit";
import { TOWER_DECK, type RoadsideKind } from "../../lib/roadside";

/**
 * The twelve roadside cool spots (lib/roadside.ts), each built once in its
 * own little kit: local meters, ground at y = 0, +z facing the road, merged
 * per material (paint goes through the atlas). Organic shapes (Big Rex, the
 * boot, the bear, the little aliens) are lofted along smooth curves; round
 * things (the saucer, rocket, water tank, burger) are lathed. Everything you
 * could bump into is marked solid.
 */

// ---- Finishes --------------------------------------------------------------
const P = (hex: string, rough = 0.6, metal = 0) => `paint|${hex}|${rough}|${metal}`;
const FIBERGLASS_GREEN = P("#4f9d47", 0.45);
const DINO_DARK = P("#3a7a36", 0.5);
const IVORY = P("#f3ead2", 0.4);
const WHITE = P("#f2efe6", 0.5);
const BLACK = P("#1b1c1e", 0.35);
const MOUTH = P("#8e2b2b", 0.6);
const RED = P("#c8372b", 0.5);
const BARN_TRIM = P("#f4f1e8", 0.7);
const YELLOW = P("#f6c445", 0.5);
const BLUE = P("#2f6fb3", 0.5);
const NAVY = P("#1f3f6b", 0.5);
const ORANGE = P("#e8741c", 0.7);
const CREAM = P("#e9dcc0", 0.8);
const DIRT = P("#6e5236", 0.97);
const DIRT_DARK = P("#4f3a27", 0.97);
const SILVER = P("#c9cfd6", 0.25, 0.9);
const GALV = P("#aab0b4", 0.4, 0.8);
const TANK_WHITE = P("#dfe4e8", 0.45, 0.5);
const DARK_STEEL = P("#33393d", 0.5, 0.6);
const PLINTH = P("#d8ccb0", 0.9);
const ALIEN = P("#7fe05a", 0.45);
const ALIEN_DARK = P("#5bb53d", 0.5);
const LEATHER = P("#7b4a26", 0.55);
const LEATHER_DARK = P("#55321a", 0.5);
const SOLE = P("#2a1a10", 0.6);
const VIEWER_GREEN = P("#2f5d3a", 0.45, 0.4);
const BUN = P("#d99a4e", 0.7);
const PATTY = P("#5a3220", 0.85);
const CHEESE = P("#f5c330", 0.5);
const LETTUCE = P("#5fae3a", 0.7);
const TOMATO = P("#d6402e", 0.5);
const RIBBON = P("#2357c4", 0.5);
const STEM = P("#5b6b2a", 0.8);
const WATER = P("#3b6f8f", 0.08, 0.2);
const WOOD = "lumber|#8a6a48";
const DARK_WOOD = "lumber|#5d4a3a";
const LIGHT_WOOD = "lumber|#b8946a";
const CARVED = "lumber|#c98f58";
const CARVED_LIGHT = "lumber|#e8c497";
const BARK = "bark|#9a7a5c";
const BARN_BOARD = "barnBoard|#9e2b22";
const TIN_ROOF = "ribSteel|#6b7075";
const STRAW = "straw|#d8b66a";
const STONE = "fieldstone|#9a8f80";
const GLASS = "glass|shop";
const GLOW_WARM = "glow|#ffe27a|1.4";
const GLOW_CYAN = "glow|#7af0ff|1.4";
const NEON = "glow|#7af0ff|1.8";

// ---- Shape helpers ---------------------------------------------------------
/** Extra transform for every piece placed by the helpers (tilts, scales). */
let XF = new THREE.Matrix4();
function within(m: THREE.Matrix4, fn: () => void) {
  const saved = XF;
  XF = saved.clone().multiply(m);
  fn();
  XF = saved;
}
const T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
const R = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z));
const S = (s: number) => new THREE.Matrix4().makeScale(s, s, s);

function emit(k: Kit, key: string, g: THREE.BufferGeometry) {
  g.applyMatrix4(XF);
  k.raw(key, g);
}
function ell(k: Kit, key: string, r: number, pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0], segs: [number, number] = [20, 14]) {
  const g = new THREE.SphereGeometry(r, segs[0], segs[1]);
  g.scale(...scale);
  g.applyMatrix4(R(...rot));
  g.translate(...pos);
  emit(k, key, g);
}
function lathe(k: Kit, key: string, profile: [number, number][], pos: V3 = [0, 0, 0], segs = 36) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  g.translate(...pos);
  emit(k, key, g);
}
function pipe(k: Kit, key: string, from: V3, to: V3, r: number, segs = 10) {
  const a = new THREE.Vector3(...from),
    b = new THREE.Vector3(...to),
    d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), segs);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(...a.add(b).multiplyScalar(0.5).toArray());
  emit(k, key, g);
}
function torus(k: Kit, key: string, radius: number, tube: number, pos: V3, rot: V3 = [0, 0, 0], arc = Math.PI * 2) {
  const g = new THREE.TorusGeometry(radius, tube, 8, 40, arc);
  g.applyMatrix4(R(...rot));
  g.translate(...pos);
  emit(k, key, g);
}
function cone(k: Kit, key: string, r: number, h: number, pos: V3, rot: V3 = [0, 0, 0], segs = 10) {
  const g = new THREE.ConeGeometry(r, h, segs);
  g.applyMatrix4(R(...rot));
  g.translate(...pos);
  emit(k, key, g);
}
function block(k: Kit, key: string, size: V3, pos: V3, rot: V3 = [0, 0, 0]) {
  const g = new THREE.BoxGeometry(...size);
  g.applyMatrix4(R(...rot));
  g.translate(...pos);
  emit(k, key, g);
}
function tubeAlong(k: Kit, key: string, points: V3[], r: number) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  emit(k, key, new THREE.TubeGeometry(curve, Math.max(12, points.length * 10), r, 6));
}

/**
 * A smooth body swept along a curve: an ellipse (`rx` across, `ry` up) at
 * each control point, blended along a Catmull-Rom spine, capped at both ends.
 */
export function loftGeometry(
  points: V3[],
  radii: [number, number][],
  opts: { segments?: number; radial?: number } = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal");
  const n = opts.segments ?? Math.max(8, (points.length - 1) * 8);
  const radial = opts.radial ?? 18;
  const pos: number[] = [],
    uv: number[] = [],
    side: number[] = [],
    caps: number[][] = [[], []];
  const up = new THREE.Vector3(0, 1, 0),
    alt = new THREE.Vector3(1, 0, 0),
    across = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    prev = new THREE.Vector3();
  const centers: THREE.Vector3[] = [],
    tangents: THREE.Vector3[] = [];
  let along = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      p = curve.getPoint(t),
      dir = curve.getTangent(t).normalize();
    across.crossVectors(dir, Math.abs(dir.dot(up)) > 0.9 ? alt : up).normalize();
    normal.crossVectors(across, dir).normalize();
    const u = t * (radii.length - 1),
      i0 = Math.min(radii.length - 2, Math.floor(u)),
      f = u - i0;
    const rx = radii[i0][0] + (radii[i0 + 1][0] - radii[i0][0]) * f,
      ry = radii[i0][1] + (radii[i0 + 1][1] - radii[i0][1]) * f;
    if (i > 0) along += p.distanceTo(prev);
    prev.copy(p);
    centers.push(p.clone());
    tangents.push(dir.clone());
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      pos.push(p.x + across.x * c * rx + normal.x * s * ry, p.y + across.y * c * rx + normal.y * s * ry, p.z + across.z * c * rx + normal.z * s * ry);
      uv.push((j / radial) * Math.PI * (rx + ry), along);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j,
        b = a + radial + 1;
      side.push(a, b, a + 1, b, b + 1, a + 1);
    }
  // End caps: a fan from each end's centre.
  for (const [end, ring] of [[0, 0], [1, n]] as const) {
    const c = pos.length / 3,
      p = centers[ring];
    pos.push(p.x, p.y, p.z);
    uv.push(0, 0);
    for (let j = 0; j < radial; j++) caps[end].push(c, ring * (radial + 1) + j + 1, ring * (radial + 1) + j);
  }
  const v = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const facing = (tri: number[], i: number) => {
    const [a, b, c] = [v(tri[i]), v(tri[i + 1]), v(tri[i + 2])];
    return b.clone().sub(a).cross(c.clone().sub(a));
  };
  const flip = (list: number[]) => {
    for (let i = 0; i < list.length; i += 3) [list[i + 1], list[i + 2]] = [list[i + 2], list[i + 1]];
  };
  // Point every face outward, whichever way the frames ended up turning.
  const mid = Math.floor(n / 2) * radial * 6;
  const out = v(side[mid]).sub(centers[Math.floor(n / 2)]);
  if (facing(side, mid).dot(out) < 0) flip(side);
  if (facing(caps[0], 0).dot(tangents[0]) > 0) flip(caps[0]);
  if (facing(caps[1], 0).dot(tangents[n]) < 0) flip(caps[1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([...side, ...caps[0], ...caps[1]]);
  g.computeVertexNormals();
  return g;
}
function loft(k: Kit, key: string, points: V3[], radii: [number, number][], radial = 18) {
  emit(k, key, loftGeometry(points, radii, { radial }));
}

/** A ribbed, squat pumpkin. */
export function pumpkinGeometry(r: number, ribs = 10) {
  const g = new THREE.SphereGeometry(r, 30, 16);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const phi = Math.atan2(z, x),
      rib = 0.9 + 0.1 * Math.pow(Math.abs(Math.sin((phi * ribs) / 2)), 0.45),
      flat = Math.hypot(x, z) / r;
    p.setXYZ(i, x * rib, y * 0.72 * (0.72 + 0.28 * flat), z * rib);
  }
  g.computeVertexNormals();
  return g;
}

/** Both sides of a solid box at `pos` (full `size`), after a uniform scale `s`. */
function solidScaled(k: Kit, size: V3, pos: V3, s: number) {
  k.solid([size[0] * s, size[1] * s, size[2] * s], [pos[0] * s, pos[1] * s, pos[2] * s]);
}

/** A ring of rails round a square deck (open on the +z side if `gap`). */
function railing(k: Kit, half: number, y: number, gap = 0) {
  const sides: [number, number, number, number][] = [
    [-half, -half, half, -half],
    [-half, -half, -half, half],
    [half, -half, half, half],
  ];
  if (gap > 0) {
    sides.push([-half, half, -gap / 2, half], [gap / 2, half, half, half]);
  } else sides.push([-half, half, half, half]);
  for (const [x0, z0, x1, z1] of sides) {
    const len = Math.hypot(x1 - x0, z1 - z0),
      mx = (x0 + x1) / 2,
      mz = (z0 + z1) / 2,
      alongX = z0 === z1;
    k.box(WOOD, alongX ? [len, 0.1, 0.12] : [0.12, 0.1, len], [mx, y + 1.05, mz]);
    k.box(WOOD, alongX ? [len, 0.07, 0.07] : [0.07, 0.07, len], [mx, y + 0.55, mz]);
    const posts = Math.max(1, Math.round(len / 1.1));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      k.box(DARK_WOOD, [0.12, 1.1, 0.12], [x0 + (x1 - x0) * t, y + 0.55, z0 + (z1 - z0) * t]);
    }
    k.solid(alongX ? [len, 1.1, 0.2] : [0.2, 1.1, len], [mx, y + 0.55, mz]);
  }
}

// ---- The landmarks ---------------------------------------------------------

/** The fire lookout: timber legs, switchback stairs, a railed deck and a windowed cab. */
function tower(k: Kit) {
  const D = TOWER_DECK;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.beam(DARK_WOOD, [sx * 3, 0, sz * 3], [sx * 2.3, D, sz * 2.3], 0.34);
    k.box(STONE, [0.9, 0.5, 0.9], [sx * 3, 0.25, sz * 3]);
    k.solid([0.7, D, 0.7], [sx * 2.65, D / 2, sz * 2.65]);
  }
  // Girts and X braces on every face, three bays high.
  for (let b = 0; b < 3; b++) {
    const y0 = (b * D) / 3,
      y1 = ((b + 1) * D) / 3,
      w0 = 3 - (0.7 * y0) / D,
      w1 = 3 - (0.7 * y1) / D;
    for (const face of [0, 1, 2, 3]) {
      const flip = (x: number, z: number): V3 => (face === 0 ? [x, 0, z] : face === 1 ? [-x, 0, z] : face === 2 ? [z, 0, x] : [z, 0, -x]);
      const at = (x: number, y: number, z: number): V3 => {
        const [a, , c] = flip(x, z);
        return [a, y, c];
      };
      k.beam(WOOD, at(-w1, y1, w1), at(w1, y1, w1), 0.16);
      k.beam(WOOD, at(-w0, y0 + 0.2, w0), at(w1, y1, w1), 0.1);
      k.beam(WOOD, at(w0, y0 + 0.2, w0), at(-w1, y1, w1), 0.1);
    }
  }
  // Switchback stairs up the front, outside the legs, with handrails.
  const flights = 4,
    rise = D / flights;
  for (let f = 0; f < flights; f++) {
    const dir = f % 2 ? -1 : 1,
      y0 = f * rise,
      x0 = -2.6 * dir,
      x1 = 2.6 * dir,
      z = 3.6;
    const steps = 9;
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      k.box(LIGHT_WOOD, [0.5, 0.06, 1.0], [x0 + (x1 - x0) * t, y0 + rise * t, z]);
    }
    for (const dz of [-0.52, 0.52]) k.beam(DARK_WOOD, [x0, y0, z + dz], [x1, y0 + rise, z + dz], 0.08, 0.25);
    k.beam(WOOD, [x0, y0 + 1, z + 0.55], [x1, y0 + rise + 1, z + 0.55], 0.06);
    k.box(LIGHT_WOOD, [1.1, 0.12, 1.2], [x1 + 0.4 * dir, y0 + rise, z]);
  }
  // The deck, its catwalk railing, and the cab with waist walls and windows.
  for (let x = -2.7; x < 2.75; x += 0.3) k.box(LIGHT_WOOD, [0.27, 0.14, 5.6], [x + 0.15, D - 0.07, 0]);
  k.solid([5.6, 0.3, 5.6], [0, D - 0.15, 0]);
  railing(k, 2.75, D);
  const C = 1.9;
  for (const [x, z] of [[-C, -C], [C, -C], [-C, C], [C, C]]) k.box(DARK_WOOD, [0.18, 2.5, 0.18], [x, D + 1.25, z]);
  for (const [len, pos, alongX] of [
    [2 * C, [0, D + 0.5, -C], true],
    [2 * C, [-C, D + 0.5, 0], false],
    [2 * C, [C, D + 0.5, 0], false],
    [1.2, [-C + 0.6, D + 0.5, C], true],
    [1.2, [C - 0.6, D + 0.5, C], true],
  ] as [number, V3, boolean][]) {
    k.box(WOOD, alongX ? [len, 1, 0.1] : [0.1, 1, len], pos);
    k.solid(alongX ? [len, 1, 0.2] : [0.2, 1, len], pos);
  }
  // Window glass and mullions above the waist walls.
  for (const [w, pos, alongX] of [
    [2 * C, [0, D + 1.65, -C], true],
    [2 * C, [-C, D + 1.65, 0], false],
    [2 * C, [C, D + 1.65, 0], false],
  ] as [number, V3, boolean][]) {
    k.box(GLASS, alongX ? [w, 1.2, 0.04] : [0.04, 1.2, w], pos);
    for (const m of [-0.33, 0.33]) k.box(DARK_WOOD, alongX ? [0.07, 1.2, 0.08] : [0.08, 1.2, 0.07], alongX ? [pos[0] + m * w, pos[1], pos[2]] : [pos[0], pos[1], pos[2] + m * w]);
  }
  // Hip roof with a little overhang, a lightning rod and a red flag.
  k.box(DARK_WOOD, [4.6, 0.18, 4.6], [0, D + 2.55, 0]);
  const roof = new THREE.ConeGeometry(3.4, 1.5, 4, 1);
  roof.rotateY(Math.PI / 4);
  k.raw(TIN_ROOF, roof, [0, D + 3.4, 0]);
  pipe(k, DARK_STEEL, [0, D + 4.1, 0], [0, D + 6.4, 0], 0.04);
  block(k, RED, [0.03, 0.55, 0.9], [0, D + 6.05, 0.46]);
  for (const x of [2.6, 4.2]) k.box(DARK_WOOD, [0.12, 1.6, 0.12], [x, 0.8, 4.55]);
  k.box(DARK_WOOD, [1.9, 0.55, 0.06], [3.4, 1.3, 4.55]);
}

/** Big Rex: a classic roadside fiberglass T-rex on a painted plinth. */
function dino(k: Kit) {
  const H = 1;
  k.box(PLINTH, [13.4, H, 4.2], [-0.8, H / 2, 0]);
  k.box(RED, [13.6, 0.14, 4.4], [-0.8, H, 0]);
  k.box(RED, [13.6, 0.14, 4.4], [-0.8, 0.07, 0]);
  k.solid([13.4, H, 4.2], [-0.8, H / 2, 0]);
  // Spine: tail tip to the back of the head. Thick at the hips, tail held out.
  loft(k, FIBERGLASS_GREEN, [
    [-7.2, H + 1.4, 0], [-5.3, H + 2.4, 0], [-3.3, H + 3.4, 0], [-1.2, H + 4.15, 0],
    [0.8, H + 4.35, 0], [2.2, H + 4.95, 0], [3.0, H + 5.85, 0], [3.45, H + 6.5, 0],
  ], [[0.1, 0.12], [0.45, 0.5], [0.85, 0.95], [1.35, 1.6], [1.25, 1.5], [0.92, 1.0], [0.7, 0.75], [0.62, 0.7]], 22);
  // A big boxy head with an open jaw full of teeth.
  loft(k, FIBERGLASS_GREEN, [[3.0, H + 6.8, 0], [3.9, H + 6.95, 0], [4.9, H + 6.75, 0], [5.7, H + 6.45, 0]], [[0.74, 0.82], [0.8, 0.76], [0.6, 0.56], [0.4, 0.36]], 20);
  loft(k, FIBERGLASS_GREEN, [[3.3, H + 6.1, 0], [4.3, H + 5.8, 0], [5.35, H + 5.55, 0]], [[0.6, 0.34], [0.5, 0.25], [0.34, 0.17]], 18);
  ell(k, MOUTH, 0.5, [4.45, H + 6.18, 0], [1.7, 0.42, 0.85]);
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) {
      const x = 3.95 + i * 0.28;
      cone(k, IVORY, 0.07, 0.3, [x, H + 6.32 - i * 0.05, s * (0.5 - i * 0.04)], [Math.PI, 0, 0], 6);
      if (i < 5) cone(k, IVORY, 0.06, 0.24, [x + 0.1, H + 5.96 - i * 0.06, s * (0.4 - i * 0.04)], [0, 0, 0], 6);
    }
  for (const s of [-1, 1]) {
    ell(k, WHITE, 0.2, [4.05, H + 7.17, s * 0.56]);
    ell(k, BLACK, 0.1, [4.18, H + 7.19, s * 0.67]);
    ell(k, DINO_DARK, 0.24, [4.0, H + 7.38, s * 0.5], [1.7, 0.45, 0.8]);
    ell(k, BLACK, 0.06, [5.62, H + 6.62, s * 0.2]);
    // Haunches, legs bent like they're about to stomp, and big clawed feet.
    ell(k, FIBERGLASS_GREEN, 1, [-1.0, H + 3.45, s * 1.05], [1.75, 1.95, 0.78]);
    loft(k, FIBERGLASS_GREEN, [[-0.9, H + 3.0, s * 1.3], [0.25, H + 1.9, s * 1.35], [-0.55, H + 0.55, s * 1.35]], [[0.75, 0.75], [0.5, 0.5], [0.32, 0.32]], 14);
    loft(k, FIBERGLASS_GREEN, [[-1.1, H + 0.32, s * 1.35], [-0.3, H + 0.34, s * 1.35], [0.75, H + 0.28, s * 1.35]], [[0.38, 0.28], [0.46, 0.3], [0.28, 0.18]], 14);
    for (const dz of [-0.22, 0, 0.22]) cone(k, IVORY, 0.08, 0.3, [0.98, H + 0.22, s * 1.35 + dz], [0, 0, -Math.PI / 2], 6);
    // Tiny arms with two fingers.
    loft(k, FIBERGLASS_GREEN, [[1.6, H + 4.1, s * 0.95], [2.1, H + 3.55, s * 1.08], [2.5, H + 3.75, s * 1.08]], [[0.24, 0.24], [0.17, 0.17], [0.12, 0.12]], 10);
    for (const dy of [-0.06, 0.08]) cone(k, IVORY, 0.04, 0.16, [2.62, H + 3.75 + dy, s * 1.08], [0, 0, -Math.PI / 2], 5);
  }
  // A row of darker scutes down the back so the silhouette reads from the road.
  for (let i = 0; i < 9; i++) {
    const x = -5.2 + i * 0.95;
    const y = x < -1 ? H + 2.4 + (x + 5.3) * 0.5 + 0.9 * (1 + (x + 5.3) / 4.5) : H + 5.4 + Math.min(1, (x - 0.8) / 1.4) * 0.55;
    ell(k, DINO_DARK, 0.22, [x, Math.min(y, H + 6.0), 0], [1.2, 0.6, 0.7]);
  }
  k.solid([10.5, 3.4, 2.8], [-1.8, H + 3.4, 0]);
  k.solid([2.4, H + 3.0, 3.4], [-0.5, H + 1.5, 0]);
  k.solid([3.0, 1.9, 1.8], [4.3, H + 6.4, 0]);
}

/** The giant cowboy boot, side-on to the road, on a fieldstone plinth. */
function boot(k: Kit) {
  const H = 0.7;
  k.box(STONE, [8.6, H, 4.2], [0.5, H / 2, 0]);
  k.solid([8.6, H, 4.2], [0.5, H / 2, 0]);
  // Foot: heel lifted, ball of the foot down, pointy toe turning up.
  loft(k, LEATHER_DARK, [
    [-2.4, H + 2.0, 0], [-1.5, H + 1.95, 0], [-0.2, H + 1.7, 0], [1.0, H + 1.4, 0], [2.2, H + 1.27, 0], [3.2, H + 1.22, 0], [3.85, H + 1.42, 0],
  ], [[1.1, 0.95], [1.2, 0.98], [1.15, 0.86], [1.05, 0.66], [0.8, 0.5], [0.45, 0.32], [0.08, 0.08]], 22);
  // Toe cap and the sole.
  loft(k, SOLE, [[-2.5, H + 0.98, 0], [-0.5, H + 0.84, 0], [1.6, H + 0.74, 0], [3.0, H + 0.86, 0], [3.8, H + 1.2, 0]], [[1.08, 0.1], [1.12, 0.12], [1.02, 0.1], [0.52, 0.08], [0.1, 0.06]], 14);
  block(k, SOLE, [1.5, 0.75, 1.9], [-1.7, H + 0.42, 0]);
  // The tall shaft with a flared top, open at the top.
  loft(k, LEATHER, [[-1.35, H + 1.8, 0], [-1.4, H + 3.5, 0], [-1.5, H + 5.5, 0], [-1.55, H + 7.3, 0]], [[1.18, 1.25], [1.08, 1.15], [1.15, 1.25], [1.25, 1.4]], 24);
  const hole = new THREE.CircleGeometry(1, 24);
  hole.rotateX(-Math.PI / 2);
  hole.scale(1.3, 1, 1.15);
  hole.translate(-1.55, H + 7.33, 0);
  emit(k, SOLE, hole);
  for (const s of [-1, 1]) {
    // Pull straps.
    torus(k, LEATHER_DARK, 0.28, 0.07, [-1.55, H + 7.45, s * 1.12], [0, 0, 0], Math.PI);
    // Fancy stitching swirls on the shaft.
    tubeAlong(k, YELLOW, [[-2.3, H + 2.6, s * 1.23], [-1.6, H + 3.6, s * 1.2], [-0.9, H + 4.2, s * 1.2], [-1.6, H + 5.0, s * 1.24], [-2.3, H + 5.8, s * 1.26], [-1.5, H + 6.6, s * 1.31], [-0.7, H + 6.9, s * 1.3]], 0.045);
    tubeAlong(k, YELLOW, [[0.2, H + 2.3, s * 1.0], [1.2, H + 1.95, s * 0.9], [2.2, H + 1.65, s * 0.62]], 0.04);
    ell(k, YELLOW, 0.32, [-1.5, H + 4.35, s * 1.2], [1, 1, 0.15]);
  }
  // A silver spur on the heel.
  pipe(k, SILVER, [-2.4, H + 1.6, 0], [-3.1, H + 1.55, 0], 0.06);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cone(k, SILVER, 0.05, 0.35, [-3.2 + Math.cos(a) * 0.16, H + 1.55 + Math.sin(a) * 0.16, 0], [0, 0, a - Math.PI / 2], 4);
  }
  k.solid([2.7, 6.0, 2.6], [-1.45, H + 4.4, 0]);
  k.solid([6.4, 1.7, 2.4], [0.7, H + 1.2, 0]);
}

/** A big red barn with a gambrel tin roof, a cupola and a quilt square (Roadside.tsx paints the quilt). */
function barn(k: Kit) {
  const w = 10,
    d = 9,
    h = 4.2,
    zc = -1;
  const gable: [number, number][] = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [3.4, 6.2], [0, 7.4], [-3.4, 6.2], [-w / 2, h]];
  k.prism(BARN_BOARD, gable, 0.3, zc + d / 2 - 0.3);
  k.prism(BARN_BOARD, gable, 0.3, zc - d / 2);
  for (const s of [-1, 1]) k.box(BARN_BOARD, [0.3, h, d], [s * (w / 2 - 0.15), h / 2, zc]);
  k.box(STONE, [w + 0.3, 0.45, d + 0.3], [0, 0.22, zc]);
  // Roof: four tin planes with a small overhang.
  const slope = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0) + 0.35,
      a = Math.atan2(y1 - y0, x1 - x0);
    for (const s of [-1, 1]) k.box(TIN_ROOF, [len, 0.12, d + 0.8], [(s * (x0 + x1)) / 2, (y0 + y1) / 2 + 0.08, zc], { rot: [0, 0, s * a] });
  };
  slope(w / 2 + 0.3, h - 0.2, 3.4, 6.25);
  slope(3.4, 6.25, 0, 7.48);
  // White trim: corners, the gable edge, and the big doors with their X.
  for (const s of [-1, 1])
    for (const z of [zc + d / 2 + 0.02, zc - d / 2 - 0.02]) k.box(BARN_TRIM, [0.3, h, 0.06], [s * (w / 2 - 0.15), h / 2, z]);
  const front = zc + d / 2 + 0.04;
  for (let i = 0; i < gable.length - 1; i++) {
    if (i === 0) continue;
    const [x0, y0] = gable[i],
      [x1, y1] = gable[i + 1];
    k.beam(BARN_TRIM, [x0, y0, front], [x1, y1, front], 0.2, 0.06);
  }
  for (const s of [-1, 1]) {
    const cx = s * 0.88;
    k.box(BARN_BOARD, [1.7, 3.3, 0.08], [cx, 1.75, front + 0.04]);
    k.box(BARN_TRIM, [1.8, 0.16, 0.1], [cx, 3.38, front + 0.08]);
    k.box(BARN_TRIM, [1.8, 0.16, 0.1], [cx, 0.18, front + 0.08]);
    k.box(BARN_TRIM, [0.16, 3.3, 0.1], [cx - 0.82, 1.75, front + 0.08]);
    k.box(BARN_TRIM, [0.16, 3.3, 0.1], [cx + 0.82, 1.75, front + 0.08]);
    k.beam(BARN_TRIM, [cx - 0.78, 0.25, front + 0.1], [cx + 0.78, 3.3, front + 0.1], 0.14, 0.06);
    k.beam(BARN_TRIM, [cx + 0.78, 0.25, front + 0.1], [cx - 0.78, 3.3, front + 0.1], 0.14, 0.06);
    // Side windows.
    for (const z of [zc - 2.4, zc + 1.4]) {
      k.box(GLASS, [0.06, 0.9, 0.9], [s * (w / 2 + 0.01), 2.6, z]);
      k.box(BARN_TRIM, [0.1, 1.05, 0.12], [s * (w / 2 + 0.03), 2.6, z - 0.5]);
      k.box(BARN_TRIM, [0.1, 1.05, 0.12], [s * (w / 2 + 0.03), 2.6, z + 0.5]);
      k.box(BARN_TRIM, [0.1, 0.12, 1.1], [s * (w / 2 + 0.03), 3.1, z]);
      k.box(BARN_TRIM, [0.1, 0.12, 1.1], [s * (w / 2 + 0.03), 2.1, z]);
    }
  }
  k.box(DARK_STEEL, [4, 0.12, 0.14], [0, 3.55, front + 0.08]);
  // Hay hood over the loft.
  k.beam(BARN_BOARD, [0, 7.4, front], [0, 7.5, front + 1.2], 0.3, 0.3);
  // Cupola with louvers, a little roof and a rooster weathervane.
  k.box(BARN_BOARD, [1.3, 1.1, 1.3], [0, 7.75, zc]);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.box(BARN_TRIM, [1.32, 0.05, 0.05], [0, 7.45 + i * 0.18, zc + s * 0.66]);
  const cap = new THREE.ConeGeometry(1.15, 0.8, 4);
  cap.rotateY(Math.PI / 4);
  k.raw(TIN_ROOF, cap, [0, 8.7, zc]);
  k.box(DARK_STEEL, [0.05, 1.2, 0.05], [0, 9.6, zc]);
  k.box(DARK_STEEL, [0.9, 0.04, 0.04], [0, 9.8, zc]);
  k.at([0, 10.05, zc], 0, () =>
    k.prism(DARK_STEEL, [[-0.35, 0], [0.25, 0], [0.4, 0.2], [0.3, 0.45], [0.1, 0.3], [-0.2, 0.35], [-0.45, 0.25]], 0.03, -0.015),
  );
  k.solid([w, 6.6, d], [0, 3.3, zc]);
}

/** A raised overlook deck with coin binoculars, a bench and a sign. */
function overlook(k: Kit) {
  const y = 1;
  for (let x = -3.85; x < 3.9; x += 0.3) k.box(LIGHT_WOOD, [0.27, 0.1, 6], [x + 0.15, y - 0.05, -0.5]);
  for (const z of [-3.2, -0.5, 2.2]) k.box(DARK_WOOD, [8, 0.25, 0.2], [0, y - 0.22, z]);
  for (const [x, z] of [[-3.8, -3.3], [3.8, -3.3], [-3.8, 2.3], [3.8, 2.3], [0, -3.3], [0, 2.3]]) k.box(DARK_WOOD, [0.28, y, 0.28], [x, y / 2, z]);
  k.solid([8, y, 6], [0, y / 2, -0.5]);
  for (let i = 0; i < 3; i++) {
    k.box(WOOD, [2.2, 0.08, 0.45], [0, (i + 1) * 0.3 - 0.04, 3.85 - i * 0.45]);
    k.solid([2.2, (i + 1) * 0.3, 0.45], [0, ((i + 1) * 0.3) / 2, 3.85 - i * 0.45]);
  }
  k.at([0, 0, -0.5], 0, () => railing(k, 3.95, y, 2.4));
  // The coin viewer: a flared pedestal, a rounded head, two eyepieces and a hood.
  lathe(k, VIEWER_GREEN, [[0.01, 0], [0.42, 0], [0.4, 0.1], [0.14, 0.3], [0.1, 1.05], [0.16, 1.15], [0.01, 1.18]], [0, y, -2.6], 24);
  ell(k, VIEWER_GREEN, 0.34, [0, y + 1.42, -2.6], [1.15, 0.85, 1.25]);
  for (const s of [-1, 1]) {
    pipe(k, BLACK, [s * 0.16, y + 1.5, -2.25], [s * 0.16, y + 1.5, -2.05], 0.09, 12);
    pipe(k, VIEWER_GREEN, [s * 0.16, y + 1.45, -2.95], [s * 0.16, y + 1.45, -3.2], 0.14, 14);
    ell(k, GLASS, 0.11, [s * 0.16, y + 1.45, -3.21], [1, 1, 0.3]);
  }
  block(k, VIEWER_GREEN, [0.55, 0.06, 0.32], [0, y + 1.62, -2.12], [-0.4, 0, 0]);
  block(k, SILVER, [0.18, 0.24, 0.08], [0.32, y + 1.3, -2.45]);
  k.solid([0.8, 1.7, 0.8], [0, y + 0.85, -2.6]);
  // A bench with a back.
  k.box(WOOD, [2.4, 0.08, 0.5], [-2.2, y + 0.45, 1.3]);
  k.box(WOOD, [2.4, 0.4, 0.06], [-2.2, y + 0.8, 1.55], { rot: [0.15, 0, 0] });
  for (const s of [-1, 1]) k.box(DARK_STEEL, [0.08, 0.45, 0.5], [-2.2 + s * 1.05, y + 0.22, 1.3]);
  k.solid([2.4, 1, 0.6], [-2.2, y + 0.5, 1.4]);
  // Sign posts by the steps (the board is painted in Roadside.tsx).
  for (const s of [-1, 1]) k.box(DARK_WOOD, [0.14, 1.6, 0.14], [2.8 + s * 0.9, 0.8, 4.4]);
  k.box(DARK_WOOD, [2, 0.8, 0.08], [2.8, 1.3, 4.38]);
}

/** An American windpump on a lattice steel tower, filling a stock tank. The fan spins (windmillRotor). */
function windmill(k: Kit) {
  const top = 11;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    pipe(k, GALV, [sx * 1.9, 0, sz * 1.9], [sx * 0.45, top, sz * 0.45], 0.09, 8);
    block(k, P("#9a9184", 0.95), [0.5, 0.35, 0.5], [sx * 1.9, 0.17, sz * 1.9]);
    k.solid([0.4, top, 0.4], [sx * 1.2, top / 2, sz * 1.2]);
  }
  const w = (y: number) => 1.9 - ((1.9 - 0.45) * y) / top;
  for (let y = 2.2; y < top; y += 2.2) {
    const a = w(y),
      b = w(y - 2.2);
    for (const [x0, z0, x1, z1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
      pipe(k, GALV, [x0 * a, y, z0 * a], [x1 * a, y, z1 * a], 0.045, 6);
      pipe(k, GALV, [x0 * b, y - 2.2, z0 * b], [x1 * a, y, z1 * a], 0.022, 5);
      pipe(k, GALV, [x1 * b, y - 2.2, z1 * b], [x0 * a, y, z0 * a], 0.022, 5);
    }
  }
  k.box(WOOD, [1.4, 0.1, 1.4], [0, top, 0]);
  // Gearbox head, the tail boom and its vane.
  block(k, DARK_STEEL, [0.55, 0.5, 0.95], [0, top + 0.55, 0.1]);
  cone(k, DARK_STEEL, 0.28, 0.3, [0, top + 0.85, 0.1], [0, 0, 0], 12);
  pipe(k, DARK_STEEL, [0, top + 0.55, -0.3], [0, top + 0.7, -3.0], 0.05);
  pipe(k, DARK_STEEL, [0, top + 0.95, -0.3], [0, top + 0.75, -2.6], 0.025);
  block(k, RED, [0.04, 1.3, 2.1], [0, top + 0.75, -3.55]);
  block(k, WHITE, [0.05, 0.25, 1.9], [0, top + 0.75, -3.55]);
  // Pump rod and the spout into the stock tank.
  pipe(k, DARK_STEEL, [0, top + 0.3, 0.1], [0, 0.3, 0.1], 0.03);
  pipe(k, GALV, [0, 0.9, 0.1], [2.6, 0.9, 1.9], 0.07);
  pipe(k, GALV, [2.6, 0.9, 1.9], [2.75, 0.6, 2.0], 0.07);
  lathe(k, GALV, [[1.85, 0], [1.85, 0.8], [1.95, 0.82], [1.95, 0.75], [1.78, 0.75], [1.78, 0.05], [0.01, 0.05]], [3.4, 0, 2.6], 40);
  const water = new THREE.CircleGeometry(1.76, 32);
  water.rotateX(-Math.PI / 2);
  water.translate(3.4, 0.62, 2.6);
  emit(k, WATER, water);
  k.solid([3.8, 0.85, 3.8], [3.4, 0.42, 2.6]);
}

/** The windmill's fan, built round its own hub (spun by Roadside.tsx). */
export const WINDMILL_HUB: V3 = [0, 11.55, 0.7];
function windmillRotor(k: Kit) {
  pipe(k, DARK_STEEL, [0, 0, -0.15], [0, 0, 0.2], 0.16, 14);
  cone(k, DARK_STEEL, 0.16, 0.25, [0, 0, 0.32], [Math.PI / 2, 0, 0], 14);
  torus(k, GALV, 0.62, 0.035, [0, 0, 0]);
  torus(k, GALV, 1.95, 0.045, [0, 0, 0]);
  torus(k, GALV, 1.3, 0.025, [0, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pipe(k, GALV, [0, 0, 0], [Math.cos(a) * 1.95, Math.sin(a) * 1.95, 0], 0.025, 5);
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.34, 1.36, 0.02);
    g.rotateY(0.42);
    g.translate(0, 1.28, 0);
    g.rotateZ(a);
    emit(k, i % 2 ? GALV : SILVER, g);
  }
}

/** The HANK COUNTY water tower: four legs, a balcony and a rounded tank. */
function waterTower(k: Kit) {
  const leg = 10.2;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    pipe(k, TANK_WHITE, [sx * 3.4, 0, sz * 3.4], [sx * 2.6, leg + 1.2, sz * 2.6], 0.24, 12);
    lathe(k, P("#9a9184", 0.95), [[0.01, 0], [0.6, 0], [0.5, 0.5], [0.01, 0.5]], [sx * 3.4, 0, sz * 3.4], 12);
    k.solid([0.7, leg, 0.7], [sx * 3, leg / 2, sz * 3]);
  }
  for (const y of [4.2, 8.4]) {
    const a = 3.4 - (0.8 * y) / (leg + 1.2);
    for (const [x0, z0, x1, z1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
      pipe(k, TANK_WHITE, [x0 * a, y, z0 * a], [x1 * a, y, z1 * a], 0.1, 8);
      const b = 3.4 - (0.8 * (y - 4.2)) / (leg + 1.2);
      pipe(k, DARK_STEEL, [x0 * b, y - 4.2, z0 * b], [x1 * a, y, z1 * a], 0.035, 5);
      pipe(k, DARK_STEEL, [x1 * b, y - 4.2, z1 * b], [x0 * a, y, z0 * a], 0.035, 5);
    }
  }
  pipe(k, TANK_WHITE, [0, 0, 0], [0, leg, 0], 0.5, 16);
  // Balcony ring with railing.
  lathe(k, DARK_STEEL, [[3.5, leg + 0.4], [4.5, leg + 0.4], [4.5, leg + 0.52], [3.5, leg + 0.52], [3.5, leg + 0.4]], [0, 0, 0], 40);
  torus(k, DARK_STEEL, 4.45, 0.04, [0, leg + 1.5, 0], [Math.PI / 2, 0, 0]);
  torus(k, DARK_STEEL, 4.45, 0.03, [0, leg + 1.0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    pipe(k, DARK_STEEL, [Math.cos(a) * 4.45, leg + 0.5, Math.sin(a) * 4.45], [Math.cos(a) * 4.45, leg + 1.5, Math.sin(a) * 4.45], 0.03, 4);
  }
  // The tank: rounded bottom, a straight band, a cone roof and a ball on top.
  const bowl: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    bowl.push([Math.max(0.01, 3.7 * Math.sin(a)), leg + 1.6 - 1.7 * Math.cos(a)]);
  }
  lathe(k, TANK_WHITE, [...bowl, [3.7, leg + 4.6], [3.85, leg + 4.62], [0.4, leg + 6.1], [0.22, leg + 6.4], [0.01, leg + 6.45]], [0, 0, 0], 48);
  ell(k, TANK_WHITE, 0.26, [0, leg + 6.62, 0]);
  torus(k, DARK_STEEL, 3.72, 0.05, [0, leg + 4.6, 0], [Math.PI / 2, 0, 0]);
  // A ladder up one leg to the balcony.
  for (const dx of [-0.25, 0.25]) pipe(k, DARK_STEEL, [3.1 + dx, 0, 3.75], [2.6 + dx, leg + 0.45, 3.25], 0.03, 5);
  for (let y = 0.4; y < leg; y += 0.4) {
    const t = y / (leg + 0.45);
    pipe(k, DARK_STEEL, [2.85 - 0.5 * t, y, 3.75 - 0.5 * t], [3.35 - 0.5 * t, y, 3.75 - 0.5 * t], 0.02, 4);
  }
  k.solid([7.6, 5.4, 7.6], [0, leg + 3.6, 0]);
}

/** A friendly flying saucer, nose-down in a dirt furrow, with three little aliens waving. */
function ufo(k: Kit) {
  // The furrow it ploughed and the crater rim.
  for (const s of [-1, 1]) loft(k, DIRT, [[s * 2.3, 0.1, -4.6], [s * 2.0, 0.05, -6.8], [s * 1.4, 0, -8.6]], [[0.75, 0.55], [0.55, 0.38], [0.2, 0.12]], 10);
  const trough = new THREE.CircleGeometry(1, 20);
  trough.rotateX(-Math.PI / 2);
  trough.scale(1.6, 1, 4.2);
  trough.translate(0, 0.03, -6.3);
  emit(k, DIRT_DARK, trough);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2,
      r = 5.1 + 0.4 * Math.sin(i * 2.3);
    if (Math.sin(a) < -0.75) continue;
    ell(k, DIRT, 0.9, [Math.cos(a) * r, 0.12, Math.sin(a) * r], [1.5, 0.5, 0.9], [0, -a, 0], [12, 8]);
  }
  for (const [x, z, s] of [[3.6, -2.8, 0.5], [-3.9, -1.6, 0.4], [4.4, 1.5, 0.3]]) ell(k, P("#8a8278", 0.95), s, [x, s * 0.5, z], [1.3, 0.8, 1], [0, x, 0], [8, 6]);
  // The saucer, tilted into the ground.
  within(T(0, 1.35, -0.3).multiply(R(0.24, 0, -0.13)), () => {
    lathe(k, SILVER, [[0.01, -0.58], [1.4, -0.62], [3.0, -0.44], [4.3, -0.13], [4.75, 0], [4.3, 0.13], [3.0, 0.36], [1.9, 0.52], [0.01, 0.56]], [0, 0, 0], 56);
    torus(k, DARK_STEEL, 4.62, 0.1, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ell(k, i % 2 ? GLOW_CYAN : GLOW_WARM, 0.15, [Math.cos(a) * 4.5, 0.06, Math.sin(a) * 4.5], [1, 1, 1], [0, 0, 0], [10, 8]);
    }
    const dome = new THREE.SphereGeometry(1.75, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.translate(0, 0.48, 0);
    emit(k, GLASS, dome);
    torus(k, SILVER, 1.78, 0.09, [0, 0.5, 0], [Math.PI / 2, 0, 0]);
    torus(k, GLOW_CYAN, 1.35, 0.1, [0, -0.6, 0], [Math.PI / 2, 0, 0]);
    // An open hatch with a little ramp.
    block(k, SILVER, [1.1, 0.06, 1.6], [0, -0.75, 3.4], [0.5, 0, 0]);
  });
  k.solid([9, 2.4, 9], [0, 1.2, -0.3]);
  for (const x of [3.8, 5.4]) k.box(DARK_WOOD, [0.12, 1.1, 0.12], [x, 0.55, 5.15]);
  k.box(DARK_WOOD, [1.9, 0.6, 0.06], [4.6, 0.8, 5.15]);
  // Three little green visitors waving at the road.
  for (const [x, z, s, yaw] of [[-2.8, 5.6, 1, 0.3], [0.1, 6.3, 1.2, 0], [2.9, 5.5, 0.95, -0.3]] as const) {
    within(T(x, 0, z).multiply(R(0, yaw, 0)).multiply(S(s)), () => alien(k));
    k.solid([0.9 * s, 1.9 * s, 0.9 * s], [x, 0.95 * s, z]);
  }
}

/** One little green alien statue, about 1.7 m to the antenna tips. */
function alien(k: Kit) {
  lathe(k, ALIEN_DARK, [[0.01, 0], [0.42, 0], [0.42, 0.08], [0.01, 0.08]], [0, 0, 0], 20);
  lathe(k, ALIEN, [[0.01, 0.08], [0.3, 0.1], [0.34, 0.35], [0.27, 0.65], [0.15, 0.86], [0.01, 0.9]], [0, 0, 0], 20);
  ell(k, ALIEN, 0.44, [0, 1.2, 0], [1.15, 1, 1]);
  ell(k, ALIEN, 0.24, [0, 0.98, 0.1], [1, 0.8, 1]);
  for (const s of [-1, 1]) {
    ell(k, BLACK, 0.14, [s * 0.19, 1.22, 0.37], [1.1, 1.7, 0.5], [0, 0, -s * 0.45], [12, 8]);
    ell(k, WHITE, 0.03, [s * 0.16, 1.3, 0.44], [1, 1, 1], [0, 0, 0], [6, 4]);
    pipe(k, ALIEN_DARK, [s * 0.14, 1.55, 0], [s * 0.3, 1.9, -0.02], 0.025, 5);
    ell(k, GLOW_WARM, 0.07, [s * 0.3, 1.93, -0.02], [1, 1, 1], [0, 0, 0], [8, 6]);
    ell(k, ALIEN_DARK, 0.12, [s * 0.14, 0.06, 0.12], [1, 0.5, 1.5], [0, 0, 0], [8, 6]);
  }
  torus(k, BLACK, 0.09, 0.018, [0, 1.06, 0.4], [0, 0, Math.PI], Math.PI);
  // One arm down, one waving high.
  loft(k, ALIEN, [[-0.28, 0.7, 0], [-0.42, 0.5, 0.05], [-0.46, 0.33, 0.08]], [[0.07, 0.07], [0.06, 0.06], [0.05, 0.05]], 8);
  loft(k, ALIEN, [[0.28, 0.72, 0], [0.55, 0.92, 0.02], [0.68, 1.32, 0.06]], [[0.07, 0.07], [0.06, 0.06], [0.05, 0.05]], 8);
  ell(k, ALIEN, 0.09, [0.7, 1.42, 0.06]);
  for (const a of [-0.5, 0, 0.5]) pipe(k, ALIEN, [0.7, 1.45, 0.06], [0.7 + Math.sin(a) * 0.14, 1.45 + Math.cos(a) * 0.14, 0.06], 0.022, 4);
}

/** The retro diner sign: twin poles, a neon-edged board, a chaser arrow, a starburst and a giant burger. */
function diner(k: Kit) {
  for (const s of [-1, 1]) {
    pipe(k, DARK_STEEL, [s * 1.3, 0, 0], [s * 1.3, 7.2, 0], 0.2, 14);
    lathe(k, P("#9a9184", 0.95), [[0.01, 0], [0.55, 0], [0.45, 0.6], [0.01, 0.6]], [s * 1.3, 0, 0], 16);
    k.solid([0.6, 7.2, 0.6], [s * 1.3, 3.6, 0]);
  }
  // The main board: a rounded panel with a neon tube round its edge.
  const board = new THREE.Shape();
  const W = 3.6,
    Hh = 1.4,
    r = 0.5;
  board.moveTo(-W + r, -Hh);
  board.lineTo(W - r, -Hh);
  board.absarc(W - r, -Hh + r, r, -Math.PI / 2, 0, false);
  board.lineTo(W, Hh - r);
  board.absarc(W - r, Hh - r, r, 0, Math.PI / 2, false);
  board.lineTo(-W + r, Hh);
  board.absarc(-W + r, Hh - r, r, Math.PI / 2, Math.PI, false);
  board.lineTo(-W, -Hh + r);
  board.absarc(-W + r, -Hh + r, r, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(board, { depth: 0.4, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 8.4, -0.2);
  emit(k, RED, g);
  const edge = board.getSpacedPoints(80).map((p) => [p.x * 0.94, 8.4 + p.y * 0.9, 0.3] as V3);
  tubeAlong(k, NEON, edge, 0.045);
  // The arrow pointing at the road, lit by a row of chaser bulbs.
  const arrow = new THREE.Shape();
  arrow.moveTo(-3, -0.35);
  arrow.lineTo(1.9, -0.35);
  arrow.lineTo(1.9, -0.8);
  arrow.lineTo(3.2, 0);
  arrow.lineTo(1.9, 0.8);
  arrow.lineTo(1.9, 0.35);
  arrow.lineTo(-3, 0.35);
  const ag = new THREE.ExtrudeGeometry(arrow, { depth: 0.3, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
  ag.translate(0, 0, -0.15);
  ag.rotateZ(-0.28);
  ag.translate(-0.2, 6.1, 0);
  emit(k, YELLOW, ag);
  for (let i = 0; i < 9; i++) {
    const t = -2.6 + i * 0.55;
    ell(k, GLOW_WARM, 0.09, [-0.2 + t * Math.cos(-0.28), 6.1 + t * Math.sin(-0.28), 0.22], [1, 1, 1], [0, 0, 0], [8, 6]);
  }
  // A starburst on the right corner.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2,
      len = i % 2 ? 0.7 : 1.1;
    cone(k, YELLOW, 0.09, len, [3.2 + Math.cos(a) * len * 0.5, 10.2 + Math.sin(a) * len * 0.5, 0], [0, 0, a - Math.PI / 2], 4);
    ell(k, GLOW_WARM, 0.07, [3.2 + Math.cos(a) * len, 10.2 + Math.sin(a) * len, 0], [1, 1, 1], [0, 0, 0], [6, 4]);
  }
  ell(k, GLOW_WARM, 0.22, [3.2, 10.2, 0]);
  // The giant burger on top.
  within(T(-1.7, 9.95, 0), () => {
    lathe(k, BUN, [[0.01, 0], [0.95, 0], [1.05, 0.12], [1.05, 0.3], [0.01, 0.32]], [0, 0, 0], 32);
    lathe(k, PATTY, [[0.01, 0.3], [1.08, 0.3], [1.14, 0.42], [1.08, 0.56], [0.01, 0.56]], [0, 0, 0], 32);
    block(k, CHEESE, [1.95, 0.06, 1.95], [0, 0.6, 0], [0, 0.4, 0]);
    torus(k, LETTUCE, 1.02, 0.08, [0, 0.66, 0], [Math.PI / 2, 0, 0]);
    lathe(k, TOMATO, [[0.01, 0.66], [0.95, 0.66], [0.95, 0.76], [0.01, 0.76]], [0, 0, 0], 24);
    lathe(k, BUN, [[0.01, 0.76], [1.08, 0.76], [1.12, 0.9], [1.0, 1.2], [0.7, 1.42], [0.01, 1.5]], [0, 0, 0], 32);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4,
        rr = 0.25 + (i % 4) * 0.18;
      const yy = 1.5 - 0.6 * (rr / 1.1) ** 2;
      ell(k, CREAM, 0.05, [Math.cos(a) * rr, yy, Math.sin(a) * rr], [1.6, 0.6, 1], [0, a, 0], [6, 4]);
    }
  });
}

/** A retro space-race rocket on its launch pad. */
function rocket(k: Kit) {
  lathe(k, P("#b9b3a6", 0.9), [[0.01, 0], [3.7, 0], [3.7, 0.4], [3.4, 0.5], [0.01, 0.5]], [0, 0, 0], 40);
  torus(k, YELLOW, 3.55, 0.06, [0, 0.46, 0], [Math.PI / 2, 0, 0]);
  k.solid([7.4, 0.5, 7.4], [0, 0.25, 0]);
  const y0 = 0.5;
  lathe(k, DARK_STEEL, [[0.55, y0 + 1.6], [0.68, y0 + 1.1], [0.95, y0 + 0.4], [0.9, y0 + 0.38], [0.62, y0 + 1.1], [0.5, y0 + 1.6]], [0, 0, 0], 24);
  lathe(k, DARK_STEEL, [[0.01, y0 + 1.45], [1.1, y0 + 1.45]], [0, 0, 0], 32);
  lathe(k, RED, [[1.1, y0 + 1.45], [1.32, y0 + 2.2], [1.42, y0 + 3.2]], [0, 0, 0], 40);
  lathe(k, WHITE, [[1.42, y0 + 3.2], [1.46, y0 + 5.5], [1.46, y0 + 8.5]], [0, 0, 0], 40);
  lathe(k, NAVY, [[1.46, y0 + 8.5], [1.46, y0 + 9.1]], [0, 0, 0], 40);
  lathe(k, WHITE, [[1.46, y0 + 9.1], [1.42, y0 + 10.5], [1.3, y0 + 11.4]], [0, 0, 0], 40);
  lathe(k, RED, [[1.3, y0 + 11.4], [1.12, y0 + 12.6], [0.78, y0 + 13.6], [0.38, y0 + 14.4], [0.01, y0 + 14.9]], [0, 0, 0], 40);
  // Four swept fins touching the pad.
  const fin = new THREE.Shape();
  fin.moveTo(1.2, y0 + 5.0);
  fin.lineTo(1.2, y0 + 1.5);
  fin.lineTo(2.9, y0 - 0.02);
  fin.lineTo(3.15, y0 + 0.55);
  fin.lineTo(2.55, y0 + 2.6);
  for (let i = 0; i < 4; i++) {
    const g = new THREE.ExtrudeGeometry(fin, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
    g.translate(0, 0, -0.08);
    g.rotateY((i / 4) * Math.PI * 2 + Math.PI / 4);
    emit(k, RED, g);
  }
  // Portholes facing the road.
  for (const y of [y0 + 7.2, y0 + 10.2]) {
    torus(k, SILVER, 0.34, 0.07, [0, y, 1.46]);
    const glass = new THREE.CircleGeometry(0.32, 20);
    glass.translate(0, y, 1.47);
    emit(k, GLASS, glass);
  }
  k.solid([2.9, 14.4, 2.9], [0, y0 + 7.2, 0]);
  k.solid([5.2, 2.2, 5.2], [0, y0 + 1.1, 0]);
}

/** A chainsaw-carved bear standing on a big stump, holding a WELCOME board. */
function bear(k: Kit) {
  const s = 1.5;
  within(S(s), () => {
    lathe(k, BARK, [[1.3, 0], [1.18, 0.2], [1.06, 0.8], [1.02, 1.2], [0.98, 1.2]], [0, 0, 0], 28);
    const top = new THREE.CircleGeometry(1.0, 28);
    top.rotateX(-Math.PI / 2);
    top.translate(0, 1.2, 0);
    emit(k, CARVED_LIGHT, top);
    for (const r of [0.3, 0.55, 0.8]) torus(k, DARK_WOOD, r, 0.012, [0, 1.205, 0], [Math.PI / 2, 0, 0]);
    for (const x of [-1, 1]) {
      loft(k, CARVED, [[x * 0.38, 1.2, 0], [x * 0.42, 1.65, 0], [x * 0.45, 2.05, 0]], [[0.36, 0.36], [0.4, 0.4], [0.44, 0.44]], 14);
      ell(k, CARVED, 0.22, [x * 0.4, 1.3, 0.25], [1.4, 0.75, 1.9]);
    }
    loft(k, CARVED, [[0, 1.95, 0], [0, 2.6, 0.04], [0, 3.3, 0.04], [0, 3.85, 0]], [[0.62, 0.76], [0.7, 0.86], [0.62, 0.8], [0.44, 0.56]], 22);
    ell(k, CARVED_LIGHT, 0.5, [0, 2.65, 0.32], [1.05, 1.2, 0.6]);
    ell(k, CARVED, 0.5, [0, 4.25, 0.05], [1, 0.95, 0.95]);
    loft(k, CARVED_LIGHT, [[0, 4.15, 0.35], [0, 4.08, 0.62], [0, 4.04, 0.86]], [[0.28, 0.26], [0.22, 0.2], [0.17, 0.15]], 14);
    ell(k, BLACK, 0.08, [0, 4.1, 0.9], [1.3, 0.9, 0.8]);
    for (const x of [-1, 1]) {
      ell(k, BLACK, 0.055, [x * 0.18, 4.38, 0.43]);
      ell(k, CARVED, 0.17, [x * 0.36, 4.64, 0], [1, 1, 0.6]);
      ell(k, CARVED_LIGHT, 0.09, [x * 0.36, 4.64, 0.07], [1, 1, 0.4]);
      loft(k, CARVED, [[x * 0.66, 3.6, 0], [x * 0.66, 3.2, 0.3], [x * 0.5, 2.95, 0.62]], [[0.26, 0.26], [0.23, 0.23], [0.19, 0.19]], 12);
      ell(k, CARVED, 0.18, [x * 0.48, 2.9, 0.72], [1, 0.9, 0.9]);
    }
  });
  k.box(LIGHT_WOOD, [1.6 * s, 0.7 * s, 0.08], [0, 2.75 * s, 0.84 * s]);
  solidScaled(k, [2.6, 1.2, 2.6], [0, 0.6, 0], s);
  solidScaled(k, [1.7, 3.6, 1.6], [0, 3.0, 0.1], s);
}

/** A farm stand with a striped awning, hay bales, pumpkins everywhere and one prize-winning giant. */
function pumpkins(k: Kit) {
  k.box(WOOD, [4.4, 1.0, 1.4], [0, 0.5, 0]);
  k.box(LIGHT_WOOD, [4.6, 0.08, 1.6], [0, 1.02, 0]);
  k.solid([4.4, 1.0, 1.4], [0, 0.5, 0]);
  for (const x of [-2.1, 2.1]) {
    k.box(DARK_WOOD, [0.14, 2.8, 0.14], [x, 1.4, -0.65]);
    k.box(DARK_WOOD, [0.14, 2.35, 0.14], [x, 1.17, 0.65]);
  }
  for (let i = 0; i < 8; i++) k.box(i % 2 ? WHITE : RED, [0.6, 0.06, 1.95], [-2.1 + i * 0.6, 2.55, 0.05], { rot: [-0.24, 0, 0] });
  for (let i = 0; i < 8; i++) {
    const half = new THREE.CircleGeometry(0.3, 10, Math.PI, Math.PI);
    half.translate(-2.1 + i * 0.6, 2.36, 1.04);
    emit(k, i % 2 ? WHITE : RED, half);
  }
  for (const [x, z, y] of [[-3.6, 1.7, 0.25], [-2.4, 1.7, 0.25], [-3.0, 1.7, 0.75], [3.4, -1.4, 0.25]]) k.box(STRAW, [1.15, 0.5, 0.6], [x, y, z]);
  k.solid([2.6, 1, 0.8], [-3.0, 0.5, 1.7]);
  const colors = [ORANGE, P("#f08a24", 0.7), P("#d9651a", 0.7), P("#efe6d2", 0.7), ORANGE, P("#7d8f6a", 0.8)];
  const spots: [number, number, number, number][] = [
    [-1.4, 1.06, 0.1, 0.32], [-0.5, 1.06, -0.1, 0.38], [0.5, 1.06, 0.15, 0.3], [1.4, 1.06, -0.05, 0.36],
    [-3.6, 0.5, 1.7, 0.3], [-3.0, 1.0, 1.7, 0.28], [-2.4, 0.5, 1.7, 0.33], [3.4, 0.5, -1.4, 0.36],
    [2.6, 0, 1.8, 0.48], [3.5, 0, 1.0, 0.4], [1.4, 0, 2.3, 0.36], [-1.0, 0, 2.4, 0.42], [4.3, 0, -0.2, 0.5], [0.3, 0, 2.9, 0.3],
  ];
  spots.forEach(([x, y, z, r], i) => {
    const g = pumpkinGeometry(r);
    g.translate(x, y + r * 0.6, z);
    emit(k, colors[i % colors.length], g);
    tubeAlong(k, STEM, [[x, y + r * 1.0, z], [x + 0.03, y + r * 1.25, z], [x + 0.09, y + r * 1.38, z + 0.02]], Math.max(0.03, r * 0.1));
  });
  // The giant, on a pallet, with its blue ribbon.
  k.box(WOOD, [3.4, 0.18, 3.0], [-3.1, 0.09, -2.5]);
  const giant = pumpkinGeometry(1.55, 12);
  giant.translate(-3.1, 0.18 + 1.55 * 0.62, -2.5);
  emit(k, ORANGE, giant);
  tubeAlong(k, STEM, [[-3.1, 1.6, -2.5], [-3.0, 1.95, -2.5], [-2.75, 2.1, -2.4]], 0.12);
  torus(k, RIBBON, 0.22, 0.07, [-3.1, 1.1, -1.0]);
  ell(k, YELLOW, 0.14, [-3.1, 1.1, -0.98], [1, 1, 0.3]);
  for (const s of [-1, 1]) block(k, RIBBON, [0.14, 0.45, 0.03], [-3.1 + s * 0.09, 0.78, -1.0], [0, 0, s * 0.25]);
  k.solid([3.4, 2.2, 3.2], [-3.1, 1.1, -2.5]);
  // Chalkboard A-frame sign (its words are painted in Roadside.tsx).
  k.box(DARK_WOOD, [1.6, 1.1, 0.06], [3.1, 0.6, 2.4], { rot: [-0.2, 0, 0] });
}

const BUILD: Record<RoadsideKind, (k: Kit) => void> = {
  tower,
  dino,
  boot,
  barn,
  overlook,
  windmill,
  watertower: waterTower,
  ufo,
  diner,
  rocket,
  bear,
  pumpkins,
};

type Built = { parts: { key: string; geometry: THREE.BufferGeometry }[]; solids: Solid[]; rotor?: { parts: { key: string; geometry: THREE.BufferGeometry }[]; hub: V3 } };
const cache = new Map<RoadsideKind, Built>();

/** One cool spot's merged meshes and solids, in its own local meters (built once). */
export function roadsideParts(kind: RoadsideKind): Built {
  const hit = cache.get(kind);
  if (hit) return hit;
  const k = new Kit();
  XF = new THREE.Matrix4();
  k.at([0, 0, 0], 0, () => BUILD[kind](k));
  const solids = [...k.solids()];
  const built: Built = { parts: k.build({ atlas: true }), solids };
  if (kind === "windmill") {
    const r = new Kit();
    r.at([0, 0, 0], 0, () => windmillRotor(r));
    built.rotor = { parts: r.build({ atlas: true }), hub: WINDMILL_HUB };
  }
  cache.set(kind, built);
  return built;
}

export type RoadsideSign = {
  text: string;
  sub?: string;
  bg: string;
  fg: string;
  pos: V3;
  size: [number, number];
  rot?: V3;
  /** Wrap round a cylinder of this radius (centred on the local y axis). */
  curve?: number;
  /** Paint a barn-quilt star instead of words. */
  quilt?: boolean;
};

/** The painted signs on each cool spot. */
export const ROADSIDE_SIGNS: Partial<Record<RoadsideKind, RoadsideSign[]>> = {
  tower: [{ text: "LOOKOUT TOWER", sub: "CLIMB UP!", bg: "#5d4a3a", fg: "#f6c445", pos: [3.4, 1.3, 4.59], size: [1.8, 0.45] }],
  dino: [{ text: "BIG REX", sub: "HANK COUNTY'S BIGGEST LIZARD", bg: "#c8372b", fg: "#fff8e6", pos: [-0.8, 0.52, 2.12], size: [3.2, 0.62] }],
  boot: [{ text: "GIANT BOOT", sub: "SIZE 600", bg: "#5d4a3a", fg: "#f6c445", pos: [0.5, 0.36, 2.12], size: [2.6, 0.5] }],
  barn: [{ text: "", bg: "#ffffff", fg: "#000000", pos: [0, 5.35, 3.62], size: [2.3, 2.3], rot: [0, 0, Math.PI / 4], quilt: true }],
  overlook: [{ text: "LAKE OVERLOOK", sub: "LOOK THROUGH THE BINOCULARS", bg: "#2f5d3a", fg: "#f3efe0", pos: [2.8, 1.3, 4.43], size: [1.95, 0.75] }],
  watertower: [{ text: "HANK COUNTY", bg: "#dfe4e8", fg: "#1f4f7a", pos: [0, 13.25, 0], size: [6.4, 1.6], curve: 3.74 }],
  ufo: [{ text: "CRASH SITE", sub: "THE VISITORS ARE FRIENDLY", bg: "#2a2f4a", fg: "#7fe05a", pos: [4.6, 0.8, 5.19], size: [1.8, 0.5] }],
  diner: [{ text: "HANK'S DINER", sub: "OPEN 24 HOURS", bg: "#c23a2b", fg: "#fff8e6", pos: [0, 8.4, 0.29], size: [6.3, 2.3] }],
  bear: [{ text: "WELCOME", bg: "#b8946a", fg: "#3a2a1a", pos: [0, 4.13, 1.31], size: [2.2, 0.95] }],
  pumpkins: [{ text: "PUMPKINS", sub: "$5 EACH", bg: "#1f2a22", fg: "#f6a13c", pos: [3.1, 0.62, 2.44], size: [1.45, 0.95], rot: [-0.2, 0, 0] }],
  rocket: [{ text: "HANK 1", bg: "#f2efe6", fg: "#1f3f6b", pos: [0, 4.6, 0], size: [2.6, 0.65], curve: 1.475 }],
};
