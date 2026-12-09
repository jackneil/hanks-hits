/**
 * The Gulfstream G700 business jet, built in real meters and then shrunk to
 * the game's jet size (lib/transport.ts: the full 33.5 m jet does not fit the
 * apron, so it flies at about two-thirds size).
 *
 * Real proportions: a long round fuselage on the wing-to-body fairing, ten
 * big oval windows a side, a pointed nose with the wraparound cockpit
 * glass, low swept wings with upswept winglets, two engines on pylons off
 * the tail cone, the swept fin with the stabilizer on top (T-tail), the
 * airstair door down to the ground, tricycle gear.
 *
 * Inside, seen through the glass: a glass cockpit (four big screens and
 * sidesticks), then the cabin lining, a galley, two four-seat clubs of
 * cream leather with tables, a divan couch facing a credenza with a TV, a
 * rear club and the bulkhead. The cabin skin really has window holes, with
 * the same skin mirrored inward as the lining, so the seats show through the
 * windows from outside and the windows look out from inside.
 *
 * The fuselage axis is y = 0 and the nose faces +Z; the wheels touch
 * y = -AXIS_HEIGHT (real) before the shrink.
 */
import * as THREE from "three";
import { MeterKit } from "./carBodies";
import { ellipsoid } from "./modelGeometry";
import { lathe } from "./shapes";

/** Real G700: 33.5 m long. Everything below is real meters. */
export const G700_LENGTH = 33.5;
/** Fuselage outer radius and the axis height above the ground, real meters. */
const R = 1.3;
const AXIS_HEIGHT = 2.53;
const GROUND = -AXIS_HEIGHT;
/** The cabin barrel runs between these stations; nose and tail cones beyond. */
const CABIN_BACK = -6.5,
  CABIN_FRONT = 12.0;
/** Oval windows: ten a side, centers along the barrel. */
const WINDOWS = Array.from({ length: 10 }, (_, i) => 9.0 - i * 1.45);
const BAY = 1.45;
const WINDOW_LONG = 0.74,
  WINDOW_TALL = 0.54;
/** The window band, in radians either side of the waterline. */
const BAND = 0.36;

/** A piece of a lathe skin: the profile turned only through [phi0, phi0 + len]. */
function arc(profile: [number, number][], phi0: number, len: number, segs: number) {
  const g = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    segs,
    phi0,
    len,
  ).rotateX(Math.PI / 2);
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/** A partial cylinder of the barrel between z0 and z1 (theta 0 is the belly). */
function barrel(z0: number, z1: number, phi0: number, len: number, segs: number) {
  const g = new THREE.CylinderGeometry(R, R, z1 - z0, segs, 1, true, phi0, len)
    .rotateX(Math.PI / 2)
    .translate(0, 0, (z0 + z1) / 2);
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/**
 * Split a flat geometry's triangles until no edge is longer than `max`, so
 * it can bend round the barrel without its long triangles cutting inside.
 */
function tessellate(g: THREE.BufferGeometry, max: number) {
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.getAttribute("position");
  const out: number[] = [];
  const split = (a: number[], b: number[], c: number[], depth: number) => {
    const d = (u: number[], v: number[]) => Math.hypot(u[0] - v[0], u[1] - v[1]);
    const ab = d(a, b),
      bc = d(b, c),
      ca = d(c, a);
    const m = Math.max(ab, bc, ca);
    if (m <= max || depth > 8) {
      out.push(...a, ...b, ...c);
      return;
    }
    const mid = (u: number[], v: number[]) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, 0];
    if (m === ab) {
      const q = mid(a, b);
      split(a, q, c, depth + 1);
      split(q, b, c, depth + 1);
    } else if (m === bc) {
      const q = mid(b, c);
      split(a, b, q, depth + 1);
      split(a, q, c, depth + 1);
    } else {
      const q = mid(c, a);
      split(a, b, q, depth + 1);
      split(q, b, c, depth + 1);
    }
  };
  for (let i = 0; i < p.count; i += 3)
    split([p.getX(i), p.getY(i), 0], [p.getX(i + 1), p.getY(i + 1), 0], [p.getX(i + 2), p.getY(i + 2), 0], 0);
  if (src !== g) src.dispose();
  g.dispose();
  const flat = new THREE.BufferGeometry();
  flat.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  return flat;
}

/** Map a flat (z, arc length) shape onto the barrel at radius r, facing out. */
function wrap(flatShape: THREE.BufferGeometry, r: number) {
  const g = tessellate(flatShape, 0.26);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getX(i),
      phi = pos.getY(i) / R;
    pos.setXYZ(i, r * Math.sin(phi), -r * Math.cos(phi), z);
  }
  const out = g;
  // Face outward: flip the winding if the first triangle points in.
  const p = out.getAttribute("position");
  const a = new THREE.Vector3().fromBufferAttribute(p, 0),
    b = new THREE.Vector3().fromBufferAttribute(p, 1),
    c = new THREE.Vector3().fromBufferAttribute(p, 2);
  const n = b.clone().sub(a).cross(c.clone().sub(a));
  const radial = new THREE.Vector3(a.x, a.y, 0);
  if (n.dot(radial) < 0) {
    const arr = p.array as Float32Array;
    for (let i = 0; i < arr.length; i += 9)
      for (let j = 0; j < 3; j++) {
        const t = arr[i + 3 + j];
        arr[i + 3 + j] = arr[i + 6 + j];
        arr[i + 6 + j] = t;
      }
    p.needsUpdate = true;
  }
  out.deleteAttribute("normal");
  out.computeVertexNormals();
  return out;
}

/** An oval (rounded rectangle) path, as Shape or hole, centered on (z, s). */
function oval(z: number, s: number, long: number, tall: number, hole: boolean) {
  const path = hole ? new THREE.Path() : new THREE.Shape();
  const pts: THREE.Vector2[] = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 * (hole ? -1 : 1);
    // A superellipse: Gulfstream's windows are rounder-cornered rectangles.
    const c = Math.cos(a),
      sn = Math.sin(a);
    pts.push(
      new THREE.Vector2(
        z + (long / 2) * Math.sign(c) * Math.pow(Math.abs(c), 0.7),
        s + (tall / 2) * Math.sign(sn) * Math.pow(Math.abs(sn), 0.7),
      ),
    );
  }
  path.setFromPoints(pts);
  return path;
}

/** One window bay of skin: the panel round one oval window, with the hole. */
function bayPanel(zc: number, phiC: number, r: number) {
  const s0 = (phiC - BAND) * R,
    s1 = (phiC + BAND) * R;
  const shape = new THREE.Shape([
    new THREE.Vector2(zc - BAY / 2, s0),
    new THREE.Vector2(zc + BAY / 2, s0),
    new THREE.Vector2(zc + BAY / 2, s1),
    new THREE.Vector2(zc - BAY / 2, s1),
  ]);
  shape.holes.push(oval(zc, phiC * R, WINDOW_LONG, WINDOW_TALL, true) as THREE.Path);
  // Split the long edges so the panel bends round the barrel.
  return wrap(new THREE.ShapeGeometry(shape, 2), r);
}

/** The glass in one window. */
function windowGlass(zc: number, phiC: number, r: number) {
  return wrap(new THREE.ShapeGeometry(oval(zc, phiC * R, WINDOW_LONG + 0.04, WINDOW_TALL + 0.04, false) as THREE.Shape, 2), r);
}

/** The same skin seen from inside: mirrored (which turns it inward) and pulled in. */
function inward(g: THREE.BufferGeometry, by: number) {
  const k = (R - by) / R;
  const out = g.clone().scale(-k, k, 1);
  out.deleteAttribute("normal");
  out.computeVertexNormals();
  return out;
}

/** A swept, tapered flying surface from a planform outline, `thick` deep. */
export function surface(outline: [number, number][], thick: number) {
  const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelSize: thick * 0.4,
    bevelThickness: thick * 0.4,
    bevelSegments: 1,
  }).translate(0, 0, -thick / 2);
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/** Mirror a part to the other side (-x), keeping its faces outward. */
export function mirrorX(g: THREE.BufferGeometry) {
  g.scale(-1, 1, 1);
  const p = g.getAttribute("position").array as Float32Array;
  for (let i = 0; i < p.length; i += 9)
    for (let j = 0; j < 3; j++) {
      const t = p[i + 3 + j];
      p[i + 3 + j] = p[i + 6 + j];
      p[i + 6 + j] = t;
    }
  g.getAttribute("position").needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** The tail cone rises toward the tail (upsweep): lift points behind the barrel. */
function upsweep(g: THREE.BufferGeometry) {
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z < CABIN_BACK) pos.setY(i, pos.getY(i) + 0.065 * (CABIN_BACK - z));
  }
  g.computeVertexNormals();
  return g;
}

/** Seat of cream leather facing +Z (front) or -Z, on the cabin floor. */
function clubSeat(k: MeterKit, x: number, z: number, facing: 1 | -1, floor: number) {
  k.box("trim", [0.62, 0.2, 0.6], [x, floor + 0.36, z], 0.08, undefined, 2);
  k.box("trim", [0.62, 0.68, 0.16], [x, floor + 0.78, z - facing * 0.3], 0.07, [facing * -0.12, 0, 0], 2);
  k.box("trim", [0.34, 0.18, 0.12], [x, floor + 1.2, z - facing * 0.34], 0.05);
  for (const s of [-1, 1]) k.box("trim", [0.1, 0.2, 0.55], [x + s * 0.32, floor + 0.55, z - facing * 0.02], 0.04);
  k.box("dark", [0.4, 0.26, 0.4], [x, floor + 0.13, z], 0.03);
}

/** Pull-out table off the sidewall between two facing seats. */
function table(k: MeterKit, x: number, z: number, floor: number) {
  k.box("wood", [0.55, 0.04, 0.85], [x, floor + 0.72, z], 0.02);
  k.box("chrome", [0.04, 0.68, 0.04], [x - Math.sign(x) * 0.0, floor + 0.36, z], 0.01);
}

export function buildG700(k: MeterKit, cockpit: (k: MeterKit) => void) {
  // ---- Fuselage -----------------------------------------------------------
  // Nose cone ahead of the cockpit glass, the cockpit section split round
  // its windows, the barrel with window bays, the upswept tail cone.
  k.add("paint", lathe([[R * 0.75, 14.4], [R * 0.68, 15.0], [R * 0.5, 15.8], [R * 0.28, 16.4], [0.04, 16.75]], [0, 0, 0], "z", 28));
  const cockpitProfile: [number, number][] = [
    [R, CABIN_FRONT],
    [R * 0.98, 13.0],
    [R * 0.9, 13.8],
    [R * 0.75, 14.4],
  ];
  const sill = Math.PI / 2 + 0.12,
    crown = 0.42;
  // Lower skin (round through the belly) and the crown strip over the glass.
  for (const part of [arc(cockpitProfile, -sill, sill * 2, 24), arc(cockpitProfile, Math.PI - crown, crown * 2, 6)]) {
    k.add("paint", part);
    // Lined inside too, or the pilots would see the runway through the floor.
    k.add("headliner", inward(part, 0.05));
  }
  for (const [p0, p1] of [
    [sill, Math.PI - crown],
    [Math.PI + crown, 2 * Math.PI - sill],
  ] as const) {
    const glass = arc(cockpitProfile, p0, p1 - p0, 8);
    k.add("glass", glass);
    k.add("glass", inward(glass, 0.0));
  }
  // The pressure bulkhead behind the radome, so the pilots look at a wall
  // past the panel instead of out through the inside of the nose.
  k.add("cabin", new THREE.CircleGeometry(R * 0.78, 24).rotateY(Math.PI).translate(0, 0, 14.3).toNonIndexed());
  // Window posts: the windshield center post and the frames between panes.
  for (const z of [12.9, 13.75]) {
    for (const s of [-1, 1]) {
      const r = z < 13.4 ? R * 0.985 : R * 0.88;
      const a0 = sill,
        a1 = Math.PI - crown;
      k.tube("gloss", [s * r * Math.sin(a0), -r * Math.cos(a0), z], [s * r * Math.sin(a1), -r * Math.cos(a1), z + 0.15], 0.035);
    }
  }
  k.tube("gloss", [0, R * 0.92, 13.55], [0, R * 0.72, 14.35], 0.04);
  // The barrel: top and bottom arcs whole, the window band in bays.
  const top = Math.PI / 2 + BAND;
  // Crown: from one band's top round over the roof to the other; belly the
  // same underneath.
  const skin: THREE.BufferGeometry[] = [
    barrel(CABIN_BACK, CABIN_FRONT, top, Math.PI - 2 * BAND, 20),
    barrel(CABIN_BACK, CABIN_FRONT, -(Math.PI / 2 - BAND), Math.PI - 2 * BAND, 20),
  ];
  const bayFront = WINDOWS[0] + BAY / 2,
    bayBack = WINDOWS[WINDOWS.length - 1] - BAY / 2;
  for (const phiC of [Math.PI / 2, (3 * Math.PI) / 2]) {
    skin.push(barrel(bayFront, CABIN_FRONT, phiC - BAND, BAND * 2, 6));
    skin.push(barrel(CABIN_BACK, bayBack, phiC - BAND, BAND * 2, 6));
    for (const z of WINDOWS) {
      skin.push(bayPanel(z, phiC, R));
      const glass = windowGlass(z, phiC, R - 0.015);
      k.add("glass", glass, inward(glass, 0.03));
    }
  }
  for (const g of skin) {
    k.add("paint", g);
    // The lining, mirrored inward a little inside the skin.
    k.add("headliner", inward(g, 0.06));
  }
  // Tail cone, upswept, with the APU exhaust at its tip.
  k.add("paint", upsweep(lathe([[0.22, -16.75], [0.5, -15.9], [0.82, -14.0], [1.08, -11.0], [1.24, -8.2], [R, CABIN_BACK]], [0, 0, 0], "z", 28)));
  k.add("dark", upsweep(lathe([[0.12, -16.85], [0.2, -16.8]], [0, 0, 0], "z", 12)));
  // Wing-to-body fairing under the barrel, and a thin cheatline.
  k.add("paint", ellipsoid([1.55, 0.75, 6.2], [0, -0.95, 0.2]));
  k.sides((s) => k.box("gloss", [0.02, 0.05, 25.5], [s * (R + 0.003), -0.42, 2.6], 0.01));

  // ---- Airstair door (left, forward), open with its stairs --------------
  const dz = 10.55,
    dw = 0.92;
  const sillY = -0.95,
    doorTop = 0.8;
  k.box("gap", [0.04, doorTop - sillY, dw], [R - 0.01, (doorTop + sillY) / 2, dz], 0.08);
  const steps = 6;
  const out = 2.1;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / steps;
    const x = R + t * out,
      y = sillY + (GROUND - sillY) * t;
    k.box("trim", [0.34, 0.05, dw - 0.1], [x - 0.1, y + 0.02, dz], 0.01);
  }
  for (const s of [-1, 1]) {
    const zz = dz + s * (dw / 2 - 0.03);
    k.tube("trim", [R, sillY, zz], [R + out, GROUND + 0.05, zz], 0.035);
    k.tube("chrome", [R + 0.05, sillY + 0.9, zz], [R + out, GROUND + 0.95, zz], 0.02);
    k.tube("chrome", [R + out, GROUND + 0.05, zz], [R + out, GROUND + 0.95, zz], 0.02);
  }

  // ---- Wings with winglets -------------------------------------------------
  const rootY = -0.85;
  k.sides((s) => {
    const span = 15.7;
    const wing = surface(
      [
        [0, 3.2],
        [span - 1.0, -7.3],
        [span - 1.0, -8.9],
        [0, -3.6],
      ],
      0.38,
    );
    // Planform lies in (x, z): the outline's second number is z, extruded in y.
    wing.rotateX(Math.PI / 2);
    if (s < 0) mirrorX(wing);
    // Dihedral: tips a little higher.
    const pos = wing.getAttribute("position");
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + rootY + Math.abs(pos.getX(i)) * 0.05);
    wing.computeVertexNormals();
    k.add("paint", wing);
    // Winglet: swept up and a touch outward from the tip.
    const tipX = s * (span - 1.0),
      tipY = rootY + (span - 1.0) * 0.05;
    const wl = surface(
      [
        [-7.3, 0],
        [-8.9, 0],
        [-9.6, 1.9],
        [-8.9, 1.9],
      ],
      0.1,
    ).rotateY(-Math.PI / 2);
    wl.rotateZ(-s * 0.18).translate(tipX, tipY, 0);
    k.add("paint", wl);
    k.add(s > 0 ? "navGreen" : "navRed", ellipsoid([0.08, 0.06, 0.1], [tipX + s * 0.05, tipY + 0.05, -7.4]));
    // Flap track fairings under the trailing edge.
    for (const f of [0.3, 0.52, 0.72]) {
      const x = s * (1.2 + f * (span - 2.2));
      const zte = -3.6 - (f * (span - 2.2) * 5.3) / (span - 1.0);
      k.add("paint", ellipsoid([0.12, 0.14, 0.9], [x, rootY + Math.abs(x) * 0.05 - 0.2, zte - 0.2]));
    }
  });

  // ---- Engines on pylons off the tail cone --------------------------------
  k.sides((s) => {
    const x = s * 2.45,
      y = 0.75,
      zf = -6.8,
      zr = -11.9;
    k.add("paint", lathe([[0.56, zr], [0.62, zr + 0.3], [0.8, zr + 1.5], [0.86, zf - 1.6], [0.82, zf - 0.4], [0.74, zf]], [x, y, 0], "z", 24));
    k.add("chrome", lathe([[0.74, zf - 0.12], [0.78, zf - 0.08], [0.7, zf + 0.02]], [x, y, 0], "z", 24));
    k.add("dark", lathe([[0.0, zf - 0.3], [0.7, zf - 0.25]], [x, y, 0], "z", 20));
    k.add("metal", lathe([[0.18, zf - 0.28], [0.0, zf - 0.05]], [x, y, 0], "z", 12));
    k.add("dark", lathe([[0.0, zr - 0.45], [0.3, zr - 0.35], [0.54, zr - 0.02]], [x, y, 0], "z", 16));
    k.box("paint", [Math.abs(x) - 1.0, 0.22, 2.6], [s * (Math.abs(x) + 1.0) / 2, y, -9.4], 0.08, [0, 0, -s * 0.1]);
  });

  // ---- T-tail: swept fin with the stabilizer on top ------------------------
  const fin = surface(
    [
      [-10.3, 1.0],
      [-15.2, 1.4],
      [-16.9, 5.6],
      [-14.6, 5.6],
    ],
    0.32,
  ).rotateY(-Math.PI / 2);
  k.add("paint", upsweep(fin));
  k.sides((s) => {
    const stab = surface(
      [
        [0, -14.1],
        [4.9, -16.6],
        [4.9, -17.4],
        [0, -16.95],
      ],
      0.16,
    ).rotateX(Math.PI / 2);
    if (s < 0) mirrorX(stab);
    stab.translate(0, 5.6 + 0.065 * 9.6 + 0.08, 0);
    stab.computeVertexNormals();
    k.add("paint", stab);
  });
  k.add("lamp", ellipsoid([0.08, 0.08, 0.08], [0, 5.6 + 0.65, -17.0]));

  // ---- Landing gear ----------------------------------------------------------
  const wheel = (x: number, z: number, r: number, w: number) =>
    k.add("rubber", lathe([[r * 0.55, -w / 2], [r, -w / 2 + 0.03], [r, w / 2 - 0.03], [r * 0.55, w / 2]], [x, GROUND + r, z], "x", 16));
  k.tube("metal", [0, -1.0, 12.3], [0, GROUND + 0.32, 12.3], 0.07);
  for (const x of [-0.16, 0.16]) wheel(x, 12.3, 0.32, 0.2);
  k.sides((s) => {
    k.tube("metal", [s * 2.1, rootY - 0.1, -1.6], [s * 2.1, GROUND + 0.45, -1.6], 0.1);
    for (const dzw of [-0.3, 0.3]) wheel(s * 2.1 + s * 0.02, -1.6 + dzw, 0.45, 0.28);
  });
  k.add("lamp", ellipsoid([0.06, 0.06, 0.06], [0, -0.9, 12.5]));

  // ---- Cabin -------------------------------------------------------------------
  const floor = -0.95;
  const half = Math.sqrt(R * R - floor * floor) - 0.06;
  k.box("cabin", [half * 2, 0.04, CABIN_FRONT - CABIN_BACK - 0.6], [0, floor, (CABIN_FRONT + CABIN_BACK) / 2 - 0.3], 0.01);
  // Carpet runner down the aisle.
  k.box("cushion", [0.6, 0.01, CABIN_FRONT - CABIN_BACK - 2], [0, floor + 0.025, (CABIN_FRONT + CABIN_BACK) / 2], 0.005);
  // Cockpit bulkhead with its door, the galley on the right side.
  k.box("trim", [half * 2, 1.9, 0.06], [0, floor + 0.95, 10.9], 0.02);
  k.box("gap", [0.6, 1.75, 0.07], [-0.2, floor + 0.88, 10.9], 0.02);
  k.box("wood", [0.62, 0.9, 1.0], [-half + 0.33, floor + 0.45, 9.85], 0.02);
  k.box("gloss", [0.6, 0.03, 1.0], [-half + 0.33, floor + 0.92, 9.85], 0.01);
  k.box("trim", [0.5, 0.55, 1.0], [-half + 0.28, floor + 1.55, 9.85], 0.02);
  // Two four-seat clubs with tables between the facing pairs.
  for (const zc of [7.5, 4.3]) {
    for (const x of [-0.5, 0.5]) {
      clubSeat(k, x, zc + 0.75, -1, floor);
      clubSeat(k, x, zc - 0.75, 1, floor);
      table(k, x * 1.15, zc, floor);
    }
  }
  // Divan couch along the left wall, a credenza with the TV opposite.
  k.box("trim", [0.62, 0.42, 2.4], [half - 0.33, floor + 0.21, 0.6], 0.06, undefined, 2);
  k.box("trim", [0.18, 0.6, 2.4], [half - 0.08, floor + 0.62, 0.6], 0.06, undefined, 2);
  for (const z of [-0.1, 0.6, 1.3]) k.box("cushion", [0.18, 0.32, 0.36], [half - 0.22, floor + 0.62, z], 0.06);
  k.box("wood", [0.45, 0.75, 1.8], [-half + 0.25, floor + 0.38, 0.6], 0.02);
  k.box("gloss", [0.04, 0.55, 0.9], [-half + 0.48, floor + 1.15, 0.6], 0.01);
  // Rear club pair and the bulkhead to the stateroom.
  for (const x of [-0.5, 0.5]) {
    clubSeat(k, x, -2.3, 1, floor);
    clubSeat(k, x, -3.8, -1, floor);
    table(k, x * 1.15, -3.05, floor);
  }
  k.box("trim", [half * 2, 1.9, 0.06], [0, floor + 0.95, -5.4], 0.02);
  k.box("wood", [0.7, 1.75, 0.07], [0, floor + 0.88, -5.36], 0.02);
  // Cabin lights along the ceiling.
  for (let z = -4.5; z < 10; z += 1.2) k.box("lamp", [0.5, 0.015, 0.25], [0, R - 0.24, z], 0.005);

  // ---- Flight deck -----------------------------------------------------------
  cockpit(k);
  // Overhead panel.
  k.box("dark", [0.7, 0.06, 0.9], [0, R * 0.8, 12.0], 0.02, [0.25, 0, 0]);
  for (let i = 0; i < 5; i++) k.box("amber", [0.5, 0.008, 0.02], [0, R * 0.8 - 0.035, 11.7 + i * 0.13], 0.002, [0.25, 0, 0]);
}

/** Real meters to the game's jet: the uniform shrink factor for a given length. */
export function g700Scale(length: number) {
  return length / G700_LENGTH;
}

