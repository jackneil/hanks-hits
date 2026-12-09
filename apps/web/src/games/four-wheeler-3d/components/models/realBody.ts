/**
 * Smooth, real-car coachwork: one continuous parametric surface per body.
 *
 * Why the showroom concept car (the Tesla) looks real and the old boxes did
 * not: its skin is one smooth curved surface with tight panel gaps, real
 * glass set into frames, and reflections that slide across the curves. This
 * module gives the procedural rides the same thing.
 *
 * A `BodySurface` is a tube swept along the length (Z, +Z is the nose). Its
 * cross section at any Z is a car section: a crowned top, rounded top
 * corners, an upper side leaning in (tumblehome), a shoulder, a lower side
 * with a little bow, rounded bottom corners and a flat floor. Each number is
 * keyed at a few stations and blended with a monotone cubic, so the body
 * flows the way a pressed panel does instead of stepping box to box.
 *
 * The section is addressed by `u` in [-1, 1]: 0 is the top center, +1/-1 the
 * floor center on the right/left. The `u` breakpoints are the same for every
 * section, so a region like "the side between shoulder and rocker" is the
 * same `u` band along the whole body. That makes it easy to paint regions
 * different finishes: glass in the window band, paint on the pillars, a
 * dark hairline for every door gap. Patches that share an edge share the
 * exact surface, and normals come from the analytic surface, so the shading
 * is seamless across them.
 *
 * Wheel arches are cut by pulling every skin vertex inside the opening onto
 * its edge and dropping the triangles that collapse, then lining the well
 * and rolling a lip around the opening, the way a fender is pressed.
 */
import * as THREE from "three";
import { rounded, type Point } from "./modelGeometry";

/** u breakpoints of the section, as |u| (the same on both sides). */
export const U = {
  /** End of the flat crowned top. */
  top: 0.18,
  /** End of the rounded top corner (start of the upper side). */
  corner: 0.28,
  /** The shoulder: widest line of the body. */
  shoulder: 0.5,
  /** End of the lower side (start of the bottom corner). */
  lower: 0.72,
  /** End of the bottom corner (start of the floor). */
  bottom: 0.82,
} as const;

/** One keyed station of a body section, in meters. */
export type SectionKey = {
  z: number;
  /** Floor height. */
  y0: number;
  /** Top height at the edge of the crowned top. */
  y1: number;
  /** Half width at the floor corner, the shoulder and the top corner. */
  wb: number;
  ws: number;
  wt: number;
  /** Shoulder height (the widest point). */
  ys: number;
  /** Corner radii at the floor and the top. */
  rb: number;
  rt: number;
  /** How far the middle of the top rises above `y1`. */
  crown?: number;
  /** Outward bow of the lower side, in meters. */
  bulge?: number;
};
type Field = Exclude<keyof SectionKey, "z">;
const FIELDS: Field[] = ["y0", "y1", "wb", "ws", "wt", "ys", "rb", "rt", "crown", "bulge"];
export type Section = Required<Omit<SectionKey, "z">>;

/** Monotone cubic through (xs, ys): smooth, and never overshoots a key. */
export function monotone(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  if (n === 1) return () => ys[0];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array<number>(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

/** Linear blend 0..1 with a smooth ease, for shaping helpers. */
export function smooth(a: number, b: number, v: number) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** A superellipse wheel opening, cut into the skin outside |x| > xIn. */
export type Arch = {
  z: number;
  /** Center height of the opening (about the axle). */
  y: number;
  /** Half length along Z. */
  a: number;
  /** Height of the opening above its center. */
  b: number;
  /** Squareness: 2 is round, 4 is the squared-off truck opening. */
  n: number;
  /** Only the skin further out than this is cut. */
  xIn: number;
};

/** Where a point sits against an arch: inside, and its edge projection. */
function archEdge(arch: Arch, z: number, y: number): [number, number] | null {
  const dz = (z - arch.z) / arch.a;
  if (Math.abs(dz) >= 1) return null;
  if (y <= arch.y) {
    // Below the center the opening has straight walls down to the floor.
    return [arch.z + Math.sign(dz || 1) * arch.a, y];
  }
  const dy = (y - arch.y) / arch.b;
  const s = Math.pow(Math.pow(Math.abs(dz), arch.n) + Math.pow(Math.abs(dy), arch.n), 1 / arch.n);
  if (s >= 1) return null;
  if (s < 1e-6) return [arch.z, arch.y + arch.b];
  return [arch.z + (dz / s) * arch.a, arch.y + (dy / s) * arch.b];
}

/** The opening's edge from rear floor, over the top, to front floor. */
export function archOutline(arch: Arch, floor: number, steps = 28): [number, number][] {
  const pts: [number, number][] = [];
  const wall = Math.max(0, arch.y - floor);
  if (wall > 0.005) pts.push([arch.z - arch.a, floor]);
  for (let i = 0; i <= steps; i++) {
    // Angle from the rear (pi) over the top to the front (0).
    const t = Math.PI * (1 - i / steps);
    const c = Math.cos(t),
      s = Math.sin(t);
    const k = Math.pow(Math.pow(Math.abs(c), arch.n) + Math.pow(Math.abs(s), arch.n), -1 / arch.n);
    pts.push([arch.z + c * k * arch.a, arch.y + s * k * arch.b]);
  }
  if (wall > 0.005) pts.push([arch.z + arch.a, floor]);
  return pts;
}

/** Detail level for every body built next (1 = full, 0.5 = far LOD). */
let RES = 1;
export function setBodyResolution(res: number) {
  RES = res;
}
export function bodyResolution() {
  return RES;
}
/** Small details (letters, slats, the underside) only on the close-up builds. */
export function fineDetail() {
  return RES >= 0.55;
}
/** 2 close-up (the ride you drive), 1 parked nearby, 0 far away. */
export function detailLevel(): 0 | 1 | 2 {
  return RES >= 0.55 ? 2 : RES >= 0.25 ? 1 : 0;
}

const tmpA = new THREE.Vector3(),
  tmpB = new THREE.Vector3(),
  tmpC = new THREE.Vector3(),
  tmpD = new THREE.Vector3();

export class BodySurface {
  readonly zMin: number;
  readonly zMax: number;
  private readonly f: Record<Field, (z: number) => number>;
  constructor(
    keys: SectionKey[],
    /** Extra height added to the crowned top at (x, z): a hood dome. */
    readonly lift?: (x: number, z: number) => number,
    /** Last-word edit of a blended section (a window sill that dips). */
    readonly adjust?: (s: Section, z: number) => void,
    /** Bend any surface point in place (a nose that comes to a V in plan). */
    readonly bend?: (p: THREE.Vector3) => void,
  ) {
    const sorted = [...keys].sort((a, b) => a.z - b.z);
    const zs = sorted.map((k) => k.z);
    this.zMin = zs[0];
    this.zMax = zs[zs.length - 1];
    const f = {} as Record<Field, (z: number) => number>;
    for (const field of FIELDS)
      f[field] = monotone(
        zs,
        sorted.map((k) => (k[field] ?? 0) as number),
      );
    this.f = f;
  }
  section(z: number): Section {
    const f = this.f;
    const s = {} as Section;
    for (const field of FIELDS) s[field] = f[field](z);
    this.adjust?.(s, z);
    s.rt = Math.max(0.001, Math.min(s.rt, s.wt - 0.001, (s.y1 - s.ys) * 0.95));
    s.rb = Math.max(0.001, Math.min(s.rb, s.wb - 0.001, (s.ys - s.y0) * 0.95));
    return s;
  }
  /** The point at (z, u) for an already blended section. */
  at(s: Section, z: number, u: number, out = new THREE.Vector3()): THREE.Vector3 {
    const side = u < 0 ? -1 : 1;
    const a = Math.min(1, Math.abs(u));
    let x: number, y: number;
    if (a <= U.top) {
      const t = a / U.top;
      x = t * (s.wt - s.rt);
      y = s.y1 + s.crown * (1 - t * t);
      if (this.lift) y += this.lift(x, z);
    } else if (a <= U.corner) {
      const t = (a - U.top) / (U.corner - U.top);
      const ang = (Math.PI / 2) * (1 - t);
      x = s.wt - s.rt + s.rt * Math.cos(ang);
      y = s.y1 - s.rt + s.rt * Math.sin(ang);
    } else if (a <= U.shoulder) {
      const t = (a - U.corner) / (U.shoulder - U.corner);
      x = s.wt + (s.ws - s.wt) * t;
      y = s.y1 - s.rt + (s.ys - (s.y1 - s.rt)) * t;
    } else if (a <= U.lower) {
      const t = (a - U.shoulder) / (U.lower - U.shoulder);
      x = s.ws + (s.wb - s.ws) * t + s.bulge * Math.sin(Math.PI * t);
      y = s.ys + (s.y0 + s.rb - s.ys) * t;
    } else if (a <= U.bottom) {
      const t = (a - U.lower) / (U.bottom - U.lower);
      const ang = (-Math.PI / 2) * t;
      x = s.wb - s.rb + s.rb * Math.cos(ang);
      y = s.y0 + s.rb + s.rb * Math.sin(ang);
    } else {
      const t = (a - U.bottom) / (1 - U.bottom);
      x = (s.wb - s.rb) * (1 - t);
      y = s.y0;
    }
    out.set(side * x, y, z);
    if (this.bend) this.bend(out);
    return out;
  }
  point(z: number, u: number, out = new THREE.Vector3()) {
    return this.at(this.section(z), z, u, out);
  }
  /** Outward unit normal at (z, u), from the surface itself. */
  normal(z: number, u: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 0.0025;
    const du = 0.002;
    const sz0 = this.section(z - e),
      sz1 = this.section(z + e),
      s = this.section(z);
    this.at(sz1, z + e, u, tmpA).sub(this.at(sz0, z - e, u, tmpB));
    const u0 = u - du,
      u1 = u + du;
    // Keep both samples on the same side of the top center.
    const a0 = u >= 0 ? Math.max(0, u0) : u0,
      a1 = u < 0 ? Math.min(-0.000001, u1) : u1;
    this.at(s, z, a1, tmpC).sub(this.at(s, z, a0, tmpD));
    // d/dz x d/du points outward on both flanks (u always runs floor-left,
    // up over the top, down to floor-right).
    out.crossVectors(tmpA, tmpC);
    // Fallback for collapsed spots (a pinched nose or tail).
    if (out.lengthSq() < 1e-14) {
      const q = this.at(s, z, u, tmpB);
      out.set(q.x, q.y - (s.y0 + s.y1) / 2, 0);
    }
    const p = this.at(s, z, u, tmpB);
    const cy = (s.y0 + s.y1) / 2;
    if (out.x * p.x + out.y * (p.y - cy) < 0 && Math.abs(u) > 0.01 && Math.abs(u) < 0.99) out.negate();
    return out.normalize();
  }
  /** |u| on the side band where the surface passes height y (bisection). */
  uAtHeight(z: number, y: number, side = 1): number {
    const s = this.section(z);
    let lo: number = U.corner,
      hi: number = U.bottom;
    const yAt = (a: number) => this.at(s, z, a).y;
    if (y >= yAt(lo)) return side * lo;
    if (y <= yAt(hi)) return side * hi;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (yAt(mid) > y) lo = mid;
      else hi = mid;
    }
    return (side * (lo + hi)) / 2;
  }
  /** The side of the body at height y: x (positive), from the surface. */
  sideX(z: number, y: number): number {
    return Math.abs(this.point(z, this.uAtHeight(z, y)).x);
  }
  /** u on the crowned top where it reaches half width x. */
  uAtTopX(z: number, x: number): number {
    const s = this.section(z);
    const flat = s.wt - s.rt;
    const side = x < 0 ? -1 : 1;
    return side * Math.min(U.top, (Math.abs(x) / Math.max(1e-4, flat)) * U.top);
  }
}

export type PatchOptions = {
  /** Steps along Z and around U (scaled by the body resolution). */
  nz?: number;
  nu?: number;
  /** Push the patch out along the normal (negative sinks it in). */
  offset?: number;
  arches?: Arch[];
  /** Face inward (a headliner, an inner bed wall). */
  inside?: boolean;
};

/** Distance-based steps: about one row per `step` meters, at least `min`. */
function steps(span: number, step: number, min: number) {
  return Math.max(min, Math.round((Math.abs(span) / step) * RES));
}

/**
 * One rectangle of the surface, z0..z1 by u0..u1, as non-indexed geometry
 * with position, normal and uv (merges with every other bucket piece).
 */
export function patch(
  surf: BodySurface,
  z0: number,
  z1: number,
  u0: number,
  u1: number,
  o: PatchOptions = {},
): THREE.BufferGeometry {
  if (z1 < z0) [z0, z1] = [z1, z0];
  const nz = o.nz ? Math.max(1, Math.round(o.nz * RES)) : steps(z1 - z0, 0.06, 2);
  const nu = o.nu ? Math.max(1, Math.round(o.nu * RES)) : steps((u1 - u0) * 3.2, 0.05, 2);
  const offset = o.offset ?? 0;
  const P: THREE.Vector3[] = [];
  const N: THREE.Vector3[] = [];
  const cut: boolean[] = [];
  for (let i = 0; i <= nz; i++) {
    const z = z0 + ((z1 - z0) * i) / nz;
    const s = surf.section(z);
    for (let j = 0; j <= nu; j++) {
      const u = u0 + ((u1 - u0) * j) / nu;
      // Never sample exactly on the top seam with the wrong sign.
      const uu = u === 0 && u1 < 0 ? -1e-6 : u;
      const p = surf.at(s, z, uu);
      const n = surf.normal(z, uu);
      if (offset) p.addScaledVector(n, offset);
      let moved = false;
      if (o.arches)
        for (const arch of o.arches) {
          if (Math.abs(p.x) <= arch.xIn) continue;
          const edge = archEdge(arch, p.z, p.y);
          if (edge) {
            p.z = edge[0];
            p.y = edge[1];
            moved = true;
          }
        }
      if (o.inside) n.negate();
      P.push(p);
      N.push(n);
      cut.push(moved);
    }
  }
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [];
  const W = nu + 1;
  const put = (k: number) => {
    pos.push(P[k].x, P[k].y, P[k].z);
    nor.push(N[k].x, N[k].y, N[k].z);
    uv.push((k % W) / nu, Math.floor(k / W) / nz);
  };
  const flip = !!o.inside;
  for (let i = 0; i < nz; i++)
    for (let j = 0; j < nu; j++) {
      const a = i * W + j,
        b = (i + 1) * W + j,
        c = (i + 1) * W + j + 1,
        d = i * W + j + 1;
      for (const tri of [
        [a, b, d],
        [b, c, d],
      ]) {
        if (cut[tri[0]] && cut[tri[1]] && cut[tri[2]]) continue;
        if (flip) tri.reverse();
        tri.forEach(put);
      }
    }
  return geometry(pos, nor, uv);
}

/** Both mirrored halves of a band: u0..u1 on the right and -u1..-u0 on the left. */
export function band(
  surf: BodySurface,
  z0: number,
  z1: number,
  u0: number,
  u1: number,
  o: PatchOptions = {},
): THREE.BufferGeometry[] {
  return [patch(surf, z0, z1, u0, u1, o), patch(surf, z0, z1, -u1, -u0, o)];
}

/** One flank's band: |u| from a to b on the given side, wound outward. */
export function sidePatch(
  surf: BodySurface,
  z0: number,
  z1: number,
  a: number,
  b: number,
  side: number,
  o: PatchOptions = {},
): THREE.BufferGeometry {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return side > 0 ? patch(surf, z0, z1, lo, hi, o) : patch(surf, z0, z1, -hi, -lo, o);
}

function geometry(pos: number[], nor: number[], uv: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * Flat end cap of the surface at z (the cab back wall, a grille face): the
 * whole section fanned from its middle. `dir` is +1 to face +Z.
 */
export function endCap(surf: BodySurface, z: number, dir: 1 | -1, nu = 48): THREE.BufferGeometry {
  const s = surf.section(z);
  const ring: THREE.Vector3[] = [];
  const n = Math.max(12, Math.round(nu * RES));
  for (let j = 0; j <= n; j++) ring.push(surf.at(s, z, -1 + (2 * j) / n));
  const c = new THREE.Vector3(0, (s.y0 + s.y1) / 2, z);
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [];
  for (let j = 0; j < n; j++) {
    const a = ring[j],
      b = ring[j + 1];
    const tri = dir > 0 ? [c, b, a] : [c, a, b];
    for (const p of tri) {
      pos.push(p.x, p.y, p.z);
      nor.push(0, 0, dir);
      uv.push(0, 0);
    }
  }
  return geometry(pos, nor, uv);
}

/**
 * A thin strip lying on the surface along a list of (z, u) points: door and
 * hood gaps, trim lines, a chrome window surround. `width` is across the
 * strip, `offset` lifts it off the paint so it never fights the depth test.
 */
export function ribbon(
  surf: BodySurface,
  pts: [number, number][],
  width: number,
  offset = 0.0015,
): THREE.BufferGeometry {
  const P = pts.map(([z, u]) => surf.point(z, u));
  const Nn = pts.map(([z, u]) => surf.normal(z, u));
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [];
  const left: THREE.Vector3[] = [],
    right: THREE.Vector3[] = [];
  for (let i = 0; i < P.length; i++) {
    const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    const across = new THREE.Vector3().crossVectors(Nn[i], t).normalize().multiplyScalar(width / 2);
    const base = P[i].clone().addScaledVector(Nn[i], offset);
    left.push(base.clone().add(across));
    right.push(base.clone().sub(across));
  }
  for (let i = 0; i < P.length - 1; i++) {
    const quad = [left[i], right[i], right[i + 1], left[i], right[i + 1], left[i + 1]];
    const ns = [Nn[i], Nn[i], Nn[i + 1], Nn[i], Nn[i + 1], Nn[i + 1]];
    // Face the strip outward whatever way the points run.
    const face = new THREE.Vector3()
      .subVectors(quad[1], quad[0])
      .cross(new THREE.Vector3().subVectors(quad[2], quad[0]));
    if (face.dot(Nn[i]) < 0) {
      [quad[1], quad[2]] = [quad[2], quad[1]];
      [quad[4], quad[5]] = [quad[5], quad[4]];
      [ns[1], ns[2]] = [ns[2], ns[1]];
      [ns[4], ns[5]] = [ns[5], ns[4]];
    }
    quad.forEach((p, k) => {
      pos.push(p.x, p.y, p.z);
      nor.push(ns[k].x, ns[k].y, ns[k].z);
      uv.push(0, 0);
    });
  }
  return geometry(pos, nor, uv);
}

/** A vertical gap line on both flanks at z, from height yTop down to yBottom. */
export function sideGap(
  surf: BodySurface,
  z: number,
  yTop: number,
  yBottom: number,
  width = 0.007,
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const a = surf.uAtHeight(z, yTop, side),
      b = surf.uAtHeight(z, yBottom, side);
    const pts: [number, number][] = [];
    for (let i = 0; i <= 8; i++) pts.push([z, a + ((b - a) * i) / 8]);
    out.push(ribbon(surf, pts, width));
  }
  return out;
}

/** A gap or trim line along the length on both flanks, at height y. */
export function sideLine(
  surf: BodySurface,
  z0: number,
  z1: number,
  y: number | ((z: number) => number),
  width = 0.007,
  offset = 0.0015,
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const n = Math.max(4, Math.round(Math.abs(z1 - z0) / 0.08));
  for (const side of [-1, 1]) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n;
      pts.push([z, surf.uAtHeight(z, typeof y === "number" ? y : y(z), side)]);
    }
    out.push(ribbon(surf, pts, width, offset));
  }
  return out;
}

/**
 * The inside of a wheel well: a band following the opening from the inner
 * liner edge `xIn` out to the skin, facing the tire. Both sides.
 */
export function archLiner(surf: BodySurface, arch: Arch, floor: number): THREE.BufferGeometry[] {
  const outline = archOutline(arch, floor, Math.max(10, Math.round(28 * RES)));
  const out: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const pos: number[] = [],
      nor: number[] = [],
      uv: number[] = [];
    const ring = outline.map(([z, y]) => {
      const xo = Math.max(arch.xIn + 0.01, surf.sideX(z, y) - 0.004);
      // Normal toward the middle of the opening.
      const n = new THREE.Vector3(0, arch.y - y, arch.z - z);
      if (n.lengthSq() < 1e-8) n.set(0, -1, 0);
      n.normalize();
      return {
        inner: new THREE.Vector3(side * arch.xIn, y, z),
        outer: new THREE.Vector3(side * xo, y, z),
        n,
      };
    });
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i],
        b = ring[i + 1];
      const quad = [a.inner, a.outer, b.outer, a.inner, b.outer, b.inner];
      const ns = [a.n, a.n, b.n, a.n, b.n, b.n];
      const face = new THREE.Vector3()
        .subVectors(quad[1], quad[0])
        .cross(new THREE.Vector3().subVectors(quad[2], quad[0]));
      if (face.dot(a.n) < 0) {
        [quad[1], quad[2]] = [quad[2], quad[1]];
        [quad[4], quad[5]] = [quad[5], quad[4]];
        [ns[1], ns[2]] = [ns[2], ns[1]];
        [ns[4], ns[5]] = [ns[5], ns[4]];
      }
      quad.forEach((p, k) => {
        pos.push(p.x, p.y, p.z);
        nor.push(ns[k].x, ns[k].y, ns[k].z);
        uv.push(0, 0);
      });
    }
    out.push(geometry(pos, nor, uv));
  }
  return out;
}

/**
 * A rolled lip around a wheel opening (or a bolt-on flare when `flare` is
 * wide): a tube following the edge, sitting on the skin. Both sides.
 */
export function archLip(
  surf: BodySurface,
  arch: Arch,
  floor: number,
  radius = 0.016,
  flare = 0,
): THREE.BufferGeometry[] {
  const outline = archOutline(arch, floor + radius, Math.max(10, Math.round(32 * RES)));
  const out: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const pts = outline.map(([z, y]) => {
      // Sit just outside the opening so the lip wraps its edge.
      const dz = z - arch.z,
        dy = y - arch.y;
      const len = Math.hypot(dz, Math.max(0, dy)) || 1;
      const grow = radius * 0.6 + flare * 0.5;
      const zz = z + (dz / len) * grow,
        yy = y + (Math.max(0, dy) / len) * grow;
      return new THREE.Vector3(side * (surf.sideX(zz, yy) + flare * 0.35), yy, zz);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(
      curve,
      Math.max(12, Math.round(48 * RES)),
      radius + flare * 0.5,
      Math.max(5, Math.round(8 * RES)),
      false,
    );
    out.push(tube.toNonIndexed());
    tube.dispose();
  }
  return out;
}

/** A rounded box turned to face along `normal` (a lamp, a handle on a curved panel). */
export function facingBox(
  size: Point,
  at: THREE.Vector3 | Point,
  normal: THREE.Vector3,
  radius = 0.01,
  spin = 0,
): THREE.BufferGeometry {
  const g = rounded(size, [0, 0, 0], Math.min(radius, ...size.map((v) => v / 2 - 0.0005)));
  if (spin) g.rotateZ(spin);
  const n = normal.clone().normalize();
  // Keep the box upright: build a frame from the normal and world up.
  const up = Math.abs(n.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3().crossVectors(up, n).normalize();
  const yAxis = new THREE.Vector3().crossVectors(n, xAxis).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeBasis(xAxis, yAxis, n));
  const p = Array.isArray(at) ? at : [at.x, at.y, at.z];
  g.translate(p[0], p[1], p[2]);
  return g;
}

/**
 * A flat panel with a rounded-rectangle outline in the XY plane, facing +Z,
 * extruded `depth` with a soft bevel: lamp lenses, grille surrounds, plates.
 */
export function plate(
  w: number,
  h: number,
  depth: number,
  r: number,
  bevel = 0.004,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  s.moveTo(-w / 2 + rr, -h / 2);
  s.lineTo(w / 2 - rr, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + rr);
  s.lineTo(w / 2, h / 2 - rr);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - rr, h / 2);
  s.lineTo(-w / 2 + rr, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - rr);
  s.lineTo(-w / 2, -h / 2 + rr);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + rr, -h / 2);
  // Parked and far builds skip the bevels: nobody sees a 4 mm edge at 30 m.
  // Small pieces (slats, dividers, LED bars) never need one either.
  const b = RES >= 0.55 && Math.min(w, h) > 0.06 ? Math.min(bevel, depth / 2, w / 4, h / 4) : 0;
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.0005, depth - b * 2),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: 2,
    curveSegments: RES >= 0.55 && Math.min(w, h) > 0.06 ? 4 : 1,
  });
  g.translate(0, 0, -depth / 2 + b);
  const out = g.toNonIndexed();
  g.dispose();
  out.computeVertexNormals();
  return out;
}

/** Any closed outline in the XY plane (facing +Z), extruded `depth`. */
export function outlinePlate(
  pts: [number, number][],
  depth: number,
  bevel = 0.003,
): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const b = Math.min(bevel, depth / 2);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.0005, depth - b * 2),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: 2,
    curveSegments: 6,
  });
  g.translate(0, 0, -depth / 2 + b);
  const out = g.toNonIndexed();
  g.dispose();
  out.computeVertexNormals();
  return out;
}

/** Place a +Z-facing piece: optional yaw/pitch/roll, then move to `at`. */
export function place(g: THREE.BufferGeometry, at: Point, rot: Point = [0, 0, 0]) {
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, "YXZ")));
  return g.translate(...at);
}
