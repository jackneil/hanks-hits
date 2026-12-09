/**
 * Curved-panel geometry for the vehicle models.
 *
 * modelGeometry.ts gives boxes and bars. Real machines are made of pressed,
 * rounded panels, so this adds the three shapes that do most of that work:
 *
 *   sidePanel  a side silhouette (with wheel arches cut out) pushed across
 *              the width with rounded edges: car bodies, fenders, beds.
 *   roundLoft  rounded-rectangle sections strung along the length, with
 *              smooth normals: hoods, cabs, tanks, seats, fender shells.
 *   lathe      a profile spun around an axis: lamps, tips, hubs, tires.
 *
 * Everything returns non-indexed geometry with position, normal and uv, so it
 * merges with the rest through `combine`.
 */
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import type { Point } from "./modelGeometry";

export type ZY = [number, number];

/** Points around a wheel arch, from rear to front, for a side profile. */
export function archPoints(
  z: number,
  centerY: number,
  radius: number,
  steps = 10,
  bottomY = centerY,
): ZY[] {
  const pts: ZY[] = [];
  // Start and end where the arc meets the bottom edge line.
  const dy = Math.max(-radius * 0.95, Math.min(radius * 0.95, bottomY - centerY));
  const start = Math.asin(dy / radius);
  // Rear side of the arch (z less than center) round over the top to the front.
  const a0 = Math.PI - start,
    a1 = start;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([z + Math.cos(a) * radius, centerY + Math.sin(a) * radius]);
  }
  return pts;
}

/**
 * A side silhouette in the Z/Y plane, extruded across X with rounded edges.
 * `profile` is a closed outline (counter-clockwise or clockwise, either is
 * fine). `x0` shifts the whole panel sideways.
 */
export function sidePanel(
  profile: ZY[],
  halfWidth: number,
  bevel = 0.04,
  x0 = 0,
  bevelSegments = 3,
  /** Optional plan-view shaping: returns the new X for a vertex. */
  warp?: (x: number, y: number, z: number) => number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const b = Math.min(bevel, halfWidth * 0.9);
  let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, halfWidth * 2 - b * 2),
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments,
    curveSegments: 6,
  });
  // Shape X becomes vehicle Z, extrusion becomes vehicle X.
  g.rotateY(-Math.PI / 2);
  g.translate(x0 + halfWidth - b, 0, 0);
  // A warped panel bends across its big flat sides. Those sides are one fan
  // of long triangles, so cut them small first or the paint shows creases.
  if (warp) {
    const fine = new TessellateModifier(0.14, 8).modify(g);
    g.dispose();
    g = fine;
  }
  const pos = g.getAttribute("position");
  const flatX = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) flatX[i] = pos.getX(i);
  if (warp)
    for (let i = 0; i < pos.count; i++)
      pos.setX(i, warp(pos.getX(i), pos.getY(i), pos.getZ(i)));
  g.deleteAttribute("normal");
  const out = toCreasedNormals(g, 0.7);
  if (out !== g) g.dispose();
  // The big flat sides are fanned into long thin triangles; averaged normals
  // streak across them. Give every side-face vertex its exact surface normal.
  const p = out.getAttribute("position");
  const n = out.getAttribute("normal");
  const a = new THREE.Vector3(),
    b2 = new THREE.Vector3(),
    c = new THREE.Vector3(),
    face = new THREE.Vector3();
  const e = 0.01;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b2.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    face.subVectors(c, b2).cross(a.clone().sub(b2)).normalize();
    if (Math.abs(face.x) < 0.8) continue;
    const sign = Math.sign(face.x);
    for (let j = i; j < i + 3; j++) {
      const x = flatX[j],
        y = p.getY(j),
        z = p.getZ(j);
      const dy = warp ? (warp(x, y + e, z) - warp(x, y - e, z)) / (2 * e) : 0;
      const dz = warp ? (warp(x, y, z + e) - warp(x, y, z - e)) / (2 * e) : 0;
      const v = new THREE.Vector3(sign, -sign * dy, -sign * dz).normalize();
      n.setXYZ(j, v.x, v.y, v.z);
    }
  }
  return out;
}

/**
 * Rounded rectangle sections along Z. Each section is
 * `[z, halfWidth, bottom, top, cornerRadius, topHalfWidth?]`, so a cab can
 * lean in toward the roof (tumblehome). Ends are capped flat.
 */
export function roundLoft(
  sections: number[][],
  cornerSteps = 3,
  x0 = 0,
): THREE.BufferGeometry {
  if (sections.length < 2) throw new Error("roundLoft needs two sections");
  const ring = (s: number[]) => {
    const [z, w, b, t, rr, tw = w] = s;
    const h = t - b;
    const r = Math.max(0.0005, Math.min(rr, h / 2 - 0.0005, Math.min(w, tw) - 0.0005));
    const pts: [number, number][] = [];
    // Corners: bottom right, top right, top left, bottom left.
    const corners: [number, number, number][] = [
      [w - r, b + r, -Math.PI / 2],
      [tw - r, t - r, 0],
      [-(tw - r), t - r, Math.PI / 2],
      [-(w - r), b + r, Math.PI],
    ];
    for (const [cx, cy, a0] of corners)
      for (let i = 0; i <= cornerSteps; i++) {
        const a = a0 + ((Math.PI / 2) * i) / cornerSteps;
        pts.push([x0 + cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    return pts.map(([x, y]) => [x, y, z]);
  };
  const rings = sections.map(ring);
  const n = rings[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  rings.forEach((r, j) =>
    r.forEach((p, i) => {
      pos.push(...p);
      uv.push(i / n, j / (rings.length - 1));
    }),
  );
  const ascending = sections[0][0] <= sections[sections.length - 1][0];
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i,
        b = j * n + ((i + 1) % n);
      // Wind outward whichever way the sections run along Z.
      if (ascending) idx.push(a, b, b + n, a, b + n, a + n);
      else idx.push(a, b + n, b, a, a + n, b + n);
    }
  const tube = new THREE.BufferGeometry();
  tube.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  tube.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  tube.setIndex(idx);
  tube.computeVertexNormals();
  // Flat caps with their own vertices, so the ends stay crisp.
  const caps: number[] = [];
  const capUv: number[] = [];
  const capNormals: number[] = [];
  const zFirst = sections[0][0],
    zLast = sections[sections.length - 1][0];
  for (const [r, back] of [
    [rings[0], zFirst <= zLast],
    [rings[rings.length - 1], zFirst > zLast],
  ] as const) {
    const cx = r.reduce((s, p) => s + p[0], 0) / n,
      cy = r.reduce((s, p) => s + p[1], 0) / n,
      cz = r[0][2];
    for (let i = 0; i < n; i++) {
      const p = r[i],
        q = r[(i + 1) % n];
      const tri = back ? [cx, cy, cz, ...q, ...p] : [cx, cy, cz, ...p, ...q];
      caps.push(...tri);
      capUv.push(0, 0, 0, 0, 0, 0);
      const nz = back ? -1 : 1;
      capNormals.push(0, 0, nz, 0, 0, nz, 0, 0, nz);
    }
  }
  const smooth = tube.toNonIndexed();
  tube.dispose();
  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute("position", new THREE.Float32BufferAttribute(caps, 3));
  capGeo.setAttribute("normal", new THREE.Float32BufferAttribute(capNormals, 3));
  capGeo.setAttribute("uv", new THREE.Float32BufferAttribute(capUv, 2));
  return mergeTwo(smooth, capGeo);
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const x = a.getAttribute(name),
      y = b.getAttribute(name);
    const arr = new Float32Array(x.array.length + y.array.length);
    arr.set(x.array as Float32Array, 0);
    arr.set(y.array as Float32Array, x.array.length);
    out.setAttribute(name, new THREE.BufferAttribute(arr, x.itemSize));
  }
  a.dispose();
  b.dispose();
  return out;
}

/**
 * Spin a `[radius, height]` profile around the local Y axis, then point that
 * axis along `axis` ("x", "y" or "z") and move it to `at`.
 */
export function lathe(
  profile: [number, number][],
  at: Point,
  axis: "x" | "y" | "z" = "y",
  segments = 16,
): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)),
    segments,
  );
  if (axis === "x") g.rotateZ(-Math.PI / 2);
  if (axis === "z") g.rotateX(Math.PI / 2);
  g.translate(...at);
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  return out;
}

/** A round lamp facing +Z (or -Z with `facing` -1): bezel cup plus domed lens. */
export function roundLamp(
  radius: number,
  at: Point,
  facing = 1,
): { bezel: THREE.BufferGeometry; lens: THREE.BufferGeometry } {
  const d = radius * 0.5;
  const bezel = lathe(
    [
      [radius * 0.7, -d],
      [radius * 1.05, -d * 0.4],
      [radius * 1.1, 0],
      [radius * 0.95, d * 0.15],
    ],
    [0, 0, 0],
    "z",
    16,
  );
  const lens = lathe(
    [
      [radius * 0.96, d * 0.05],
      [radius * 0.8, d * 0.3],
      [radius * 0.45, d * 0.45],
      [0, d * 0.5],
    ],
    [0, 0, 0],
    "z",
    16,
  );
  for (const g of [bezel, lens]) {
    if (facing < 0) g.rotateY(Math.PI);
    g.translate(...at);
  }
  return { bezel, lens };
}

/** Smooth 0..1 ramp between two edges, for warps. */
export function ramp(a: number, b: number, v: number) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
