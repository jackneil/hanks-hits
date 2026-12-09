import * as THREE from "three";

/**
 * Lofted anatomy helpers (a minimal copy of the approach in
 * components/animalGeometry.ts, which belongs to the world lane): bodies are
 * smooth tubes through rings rather than strings of balls, and coats are
 * painted per vertex so patterns are part of the surface.
 */
export type Vec3 = [number, number, number];
export type Ring = { c: Vec3; rx: number; ry: number };

/** Rings from [x, y, z, half width, half height]. */
export const rings = (points: Array<[number, number, number, number, number]>): Ring[] =>
  points.map(([x, y, z, rx, ry]) => ({ c: [x, y, z], rx, ry }));

/** A smooth closed tube through rings in the y-z plane. */
export function loft(input: Ring[], around = 20, steps = 5): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    input.map((r) => new THREE.Vector3(...r.c)),
    false,
    "centripetal",
  );
  const all: Ring[] = [];
  const count = (input.length - 1) * steps;
  for (let i = 0; i <= count; i++) {
    const u = i / count,
      f = u * (input.length - 1),
      k = Math.min(input.length - 2, Math.floor(f)),
      t = f - k,
      e = t * t * (3 - 2 * t),
      p = curve.getPoint(u);
    all.push({
      c: [p.x, p.y, p.z],
      rx: input[k].rx + (input[k + 1].rx - input[k].rx) * e,
      ry: input[k].ry + (input[k + 1].ry - input[k].ry) * e,
    });
  }
  const positions: number[] = [],
    indices: number[] = [];
  const tan = new THREE.Vector3(),
    side = new THREE.Vector3(),
    up = new THREE.Vector3();
  all.forEach((ring, i) => {
    const prev = all[Math.max(0, i - 1)].c,
      next = all[Math.min(all.length - 1, i + 1)].c;
    tan.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    side.set(1, 0, 0).addScaledVector(tan, -tan.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(tan, side).normalize();
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2,
        cx = Math.cos(a) * ring.rx,
        cy = Math.sin(a) * ring.ry;
      positions.push(
        ring.c[0] + side.x * cx + up.x * cy,
        ring.c[1] + side.y * cx + up.y * cy,
        ring.c[2] + side.z * cx + up.z * cy,
      );
    }
  });
  for (let i = 0; i < all.length - 1; i++)
    for (let k = 0; k < around; k++) {
      const a = i * around + k,
        b = i * around + ((k + 1) % around);
      indices.push(a, b, a + around, b, b + around, a + around);
    }
  for (const [ri, flip] of [
    [0, true],
    [all.length - 1, false],
  ] as const) {
    const center = positions.length / 3;
    positions.push(...all[ri].c);
    for (let k = 0; k < around; k++) {
      const a = ri * around + k,
        b = ri * around + ((k + 1) % around);
      if (flip) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function blob(size: Vec3, at: Vec3, w = 18, h = 12) {
  return new THREE.SphereGeometry(1, w, h).scale(...size).translate(...at);
}

/** A tapered limb or tail segment between two points. */
export function limb(from: Vec3, to: Vec3, r0: number, r1: number, seg = 10) {
  const a = new THREE.Vector3(...from),
    b = new THREE.Vector3(...to),
    d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
  );
  return g.translate(...a.add(b).multiplyScalar(0.5).toArray());
}

/** Repeatable hash noise for coat mottle. */
export function hash(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export type Painter = (part: string, p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void;

/**
 * Collects parts, paints each vertex, and merges into one geometry with a
 * colour attribute (one draw per animal part group).
 */
export class Painted {
  private list: THREE.BufferGeometry[] = [];
  constructor(private paint: Painter) {}
  add(g: THREE.BufferGeometry, part: string, fixed?: string) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.deleteAttribute("uv");
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const pos = geo.getAttribute("position"),
      nor = geo.getAttribute("normal"),
      col = new Float32Array(pos.count * 3),
      p = new THREE.Vector3(),
      n = new THREE.Vector3(),
      c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      if (fixed) c.set(fixed);
      else this.paint(part, p, n, c);
      c.toArray(col, i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.list.push(geo);
    return this;
  }
  build() {
    const merged = mergeAll(this.list);
    this.list = [];
    return merged;
  }
}

function mergeAll(list: THREE.BufferGeometry[]) {
  // Inline merge (positions, normals, colours) to avoid a utils dependency here.
  let total = 0;
  for (const g of list) total += g.getAttribute("position").count;
  const pos = new Float32Array(total * 3),
    nor = new Float32Array(total * 3),
    col = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.getAttribute("position").array as Float32Array, o * 3);
    nor.set(g.getAttribute("normal").array as Float32Array, o * 3);
    col.set(g.getAttribute("color").array as Float32Array, o * 3);
    o += g.getAttribute("position").count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
