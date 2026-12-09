/**
 * The Tesla Cybertruck body, in meters (lib/cybertruck.ts has the numbers).
 *
 * Seen from the side it is two straight lines: from the nose up to one roof
 * peak over the front seats, then straight down to the tail. Everything is
 * flat facets of bare brushed stainless steel (the "steel" bucket, a brushed
 * metal finish in cybertruckSteel.ts). From the front: the light bar across
 * the whole nose; the big angular wheel arches in dark gray cladding; the
 * armored glass; the single long wiper; flush door buttons instead of
 * handles; the bed under the vault cover (drawn in CybertruckExtras.tsx so it
 * can slide); the tailgate with the red light bar across it.
 *
 * Inside: two front seats and a three-across rear bench in black vegan
 * leather, a thin dash with the 18.5 in screen (CybertruckExtras.tsx), the
 * squircle wheel (People.tsx), the long console, door cards, floor mats and
 * a huge glass roof you can see up through.
 */
import * as THREE from "three";
import { rounded } from "./modelGeometry";
import type { MeterKit, Wheels } from "./carBodies";
import { detailLevel, place, plate } from "./realBody";

/** The side profile and stations, shared with CybertruckExtras.tsx. */
export function cybertruckShape(w: Wheels) {
  const up = (h: number) => w.ground + h;
  const F = w.fz,
    R = w.rz;
  const zNose = F + 0.95,
    zTail = R - 1.13;
  const noseH = 0.98,
    peakH = 1.791,
    tailH = 1.27;
  const zPeak = zNose - 2.55;
  /** The top line: straight up from the nose to the peak, straight down to the tail. */
  const top = (z: number) =>
    z >= zPeak
      ? noseH + ((peakH - noseH) * (zNose - z)) / (zNose - zPeak)
      : peakH - ((peakH - tailH) * (zPeak - z)) / (zPeak - zTail);
  const belt = 1.12;
  const half = 1.0135;
  /** Half width of the top surface along the length. */
  const topHalf = (z: number) =>
    z >= zPeak ? 0.72 + ((0.96 - 0.72) * (z - zPeak)) / (zNose - zPeak) : 0.72 + ((0.9 - 0.72) * (zPeak - z)) / (zPeak - zTail);
  const zBelt = zNose - (belt - noseH) / ((peakH - noseH) / (zNose - zPeak));
  return {
    up, F, R, zNose, zTail, zPeak, top, belt, half, topHalf, zBelt,
    /** Windshield base, the B pillar, the rear door end, the bed's front wall. */
    zWs: zNose - 0.78,
    zB: zPeak - 0.12,
    zRearDoor: zPeak - 1.02,
    zBed: R + 0.55 - 0.15,
    peakH, tailH, noseH,
  };
}
export type CybertruckShape = ReturnType<typeof cybertruckShape>;

/** A point on the slanted upper side at height y (x positive). */
export function upperSideX(s: CybertruckShape, z: number, y: number): number {
  const t = (y - s.belt) / Math.max(0.001, s.top(z) - s.belt);
  return s.half - 0.02 + (s.topHalf(z) - (s.half - 0.02)) * Math.min(1, Math.max(0, t));
}

/** Flat-shaded triangles from quads, with (z, y) or (z, x) UVs for the brushed grain. */
class Facets {
  pos: number[] = [];
  uv: number[] = [];
  /** One flat panel; `out` is roughly the way it should face (outside the truck). */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, uvAxis: "y" | "x" = "y", out?: THREE.Vector3) {
    let pts = [a, b, c, a, c, d];
    if (out) {
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (n.dot(out) < 0) pts = [a, c, b, a, d, c];
    }
    for (const p of pts) {
      this.pos.push(p.x, p.y, p.z);
      this.uv.push(p.z, uvAxis === "y" ? p.y : p.x);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The arch notch outline (z, y) around one axle: the angular Cybertruck arch. */
function archNotch(z: number, w: Wheels, r: number): [number, number][] {
  const g = w.ground;
  const top = w.y + r + 0.1;
  return [
    [z + r + 0.26, g + 0.4],
    [z + r + 0.12, w.y + r * 0.62],
    [z + r * 0.42, top],
    [z - r * 0.42, top],
    [z - r - 0.12, w.y + r * 0.62],
    [z - r - 0.26, g + 0.4],
  ];
}

export function buildCybertruckBody(k: MeterKit, w: Wheels) {
  const s = cybertruckShape(w);
  const { up, zNose, zTail, zPeak, top, belt, half, topHalf, zBelt, zWs, zB, zRearDoor } = s;
  const fine = detailLevel() >= 2;
  const F = s.F,
    R = s.R;

  // ---- The lower body: one flat slab, both sides, with the arch notches ----
  // Profile in (z, y): bottom edge with the two arches, top edge on the hood
  // line in front and the belt behind.
  const prof: [number, number][] = [];
  prof.push([zNose, up(0.5)]);
  prof.push([zNose - 0.06, up(0.4)]);
  prof.push(...archNotch(F, w, w.r).map(([z, y]) => [z, y] as [number, number]));
  prof.push([F - w.r - 0.4, up(0.36)]);
  prof.push(...archNotch(R, w, w.rr));
  prof.push([zTail + 0.12, up(0.42)]);
  prof.push([zTail, up(0.55)]);
  prof.push([zTail, up(belt)]);
  prof.push([zBelt, up(belt)]);
  prof.push([zNose, up(s.noseH)]);
  // A slab of this side profile spanning x from x0 to x1.
  const slabOf = (pts: [number, number][], x0: number, x1: number) => {
    const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 1 });
    g.rotateY(-Math.PI / 2).translate(x1, 0, 0);
    return g.toNonIndexed();
  };
  // The two outer side walls carry the whole profile (arches and all)...
  const wall = 0.05;
  k.add("steel", slabOf(prof, half - wall, half));
  k.add("steel", slabOf(prof, -half, -half + wall));
  // ...and between them the body is hollowed out for the cabin (down to its
  // floor) and the bed (down to the bed floor), so the seats sit inside.
  const zWsCut = s.zWs - 0.05,
    floorH = 0.62,
    bedH = 0.86;
  const cut = prof.slice(0, prof.length - 3);
  cut.push(
    [zTail, up(belt)],
    [zTail + 0.06, up(belt)],
    [zTail + 0.06, up(bedH)],
    [s.zBed, up(bedH)],
    [s.zBed, up(floorH)],
    [zWsCut, up(floorH)],
    [zWsCut, up(belt)],
    [zBelt, up(belt)],
    [zNose, up(s.noseH)],
  );
  k.add("steel", slabOf(cut, -half + wall, half - wall));

  // ---- The upper body: the slanted sides and the top, two flat runs ----
  const f = new Facets();
  const stations = [zBelt, zPeak, zTail];
  for (let i = 0; i < 2; i++) {
    const z0 = stations[i],
      z1 = stations[i + 1];
    for (const side of [-1, 1]) {
      const a = V(side * (half - 0.02), up(belt), z0),
        b = V(side * (half - 0.02), up(belt), z1),
        c = V(side * topHalf(z1), up(top(z1)), z1),
        d = V(side * topHalf(z0), up(top(z0)), z0);
      f.quad(a, b, c, d, "y", V(side, 0.4, 0));
    }
    // The top: the hood and windshield slope, then the roof down to the
    // bed's front wall (the vault cover takes over from there).
    const zz1 = i === 1 ? s.zBed : z1;
    const tl = V(-topHalf(z0), up(top(z0)), z0),
      tr = V(topHalf(z0), up(top(z0)), z0),
      bl = V(-topHalf(zz1), up(top(zz1)), zz1),
      br = V(topHalf(zz1), up(top(zz1)), zz1);
    f.quad(tl, tr, br, bl, "x", V(0, 1, 0));
  }
  // The back of the bed sides above the tailgate.
  f.quad(V(-(half - 0.02), up(belt), zTail), V(-topHalf(zTail), up(top(zTail)), zTail), V(topHalf(zTail), up(top(zTail)), zTail), V(half - 0.02, up(belt), zTail), "y", V(0, 0, -1));
  k.add("steel", f.build());

  // ---- Armored glass ----
  // Windshield: a flat pane in the slope from its base nearly to the peak.
  const onTop = (z: number, x: number, lift = 0.004) => V(x, up(top(z)) + lift, z);
  const wsTop = zPeak + 0.12;
  k.add("tint", quadGeo(onTop(zWs, -(topHalf(zWs) - 0.06)), onTop(zWs, topHalf(zWs) - 0.06), onTop(wsTop, topHalf(wsTop) - 0.05), onTop(wsTop, -(topHalf(wsTop) - 0.05))));
  // The huge glass roof, from the peak back over the rear seats.
  const roofEnd = zPeak - 0.95;
  k.add("tint", quadGeo(onTop(wsTop + 0.02, -(topHalf(wsTop) - 0.08)), onTop(wsTop + 0.02, topHalf(wsTop) - 0.08), onTop(roofEnd, topHalf(roofEnd) - 0.08), onTop(roofEnd, -(topHalf(roofEnd) - 0.08))));
  // Side windows: front and rear door glass in the slanted sides.
  const sideGlass = (z0: number, z1: number, side: number) => {
    const y0 = belt + 0.08;
    const pts = [
      [z0, y0],
      [z1, y0],
      [z1, top(z1) - 0.07],
      ...(z0 > zPeak && z1 < zPeak ? [[zPeak, top(zPeak) - 0.07]] : []),
      [z0, top(z0) - 0.07],
    ] as [number, number][];
    const ring = pts.map(([z, y]) => V(side * (upperSideX(s, z, y) + 0.004), up(y), z));
    for (let i = 1; i + 1 < ring.length; i++) k.add("tint", triGeo(ring[0], ring[i], ring[i + 1], side));
  };
  for (const side of [-1, 1]) {
    sideGlass(zB - 0.04, zWs - 0.06, side);
    sideGlass(zRearDoor + 0.05, zB - 0.08, side);
  }

  // From far away the shape, the glass and the lights are all that show.
  if (detailLevel() === 0) {
    k.add("lamp", place(plate(half * 2 - 0.08, 0.03, 0.02, 0.008), [0, up(s.noseH - 0.02), zNose + 0.006]));
    k.add("red", place(plate(half * 2 - 0.06, 0.035, 0.02, 0.01), [0, up(s.tailH - 0.06), zTail - 0.006], [0, Math.PI, 0]));
    for (const [z, r] of [[F, w.r], [R, w.rr]] as const)
      k.sides((side) => k.box("dark", [0.06, r + 0.3, r * 2 + 0.5], [side * (half + 0.02), w.y + 0.1, z], 0.01));
    return;
  }
  // ---- Panel seams (the steel is cut into big flat panels) ----
  const seam = (z: number, y0: number, y1: number) =>
    k.sides((side) => {
      const x = y1 <= belt ? half + 0.001 : upperSideX(s, z, (y0 + y1) / 2) + 0.002;
      k.box("gap", [0.004, y1 - y0, 0.008], [side * x, up((y0 + y1) / 2), z], 0.001);
    });
  for (const z of [zWs - 0.06, zB, zRearDoor]) seam(z, 0.45, belt);
  // The crease along the belt and the hood/frunk seams.
  k.sides((side) => k.box("gap", [0.004, 0.008, zNose - zTail - 0.3], [side * (half + 0.001), up(belt), (zNose + zTail) / 2 - 0.1], 0.001));
  k.box("gap", [half * 2 - 0.2, 0.006, 0.008], [0, up(top(zNose - 0.12)) + 0.003, zNose - 0.12], 0.001, [-0.3, 0, 0]);
  k.box("gap", [half * 2 - 0.3, 0.006, 0.008], [0, up(top(zWs + 0.03)) + 0.003, zWs + 0.03], 0.001, [-0.3, 0, 0]);

  // ---- Light bars ----
  // Front: one thin white bar right across the nose's top edge.
  k.add("lamp", place(plate(half * 2 - 0.08, 0.022, 0.02, 0.008), [0, up(s.noseH - 0.02), zNose + 0.006]));
  k.add("lens", place(plate(half * 2 - 0.06, 0.03, 0.02, 0.01), [0, up(s.noseH - 0.02), zNose + 0.01]));
  // Back: the red bar right across the tailgate top.
  k.add("red", place(plate(half * 2 - 0.06, 0.035, 0.02, 0.01), [0, up(s.tailH - 0.06), zTail - 0.006], [0, Math.PI, 0]));
  // Tailgate seams.
  k.box("gap", [half * 2 - 0.1, 0.006, 0.006], [0, up(0.62), zTail - 0.002], 0.001);
  k.sides((side) => k.box("gap", [0.006, s.tailH - 0.66, 0.006], [side * (half - 0.05), up((s.tailH + 0.62) / 2), zTail - 0.002], 0.001));

  // ---- Dark cladding: the angular arch flares, the rocker, the bumpers ----
  for (const [z, r] of [[F, w.r], [R, w.rr]] as const) {
    const notch = archNotch(z, w, r);
    const outer = notch.map(([zz, y]) => new THREE.Vector2(zz + Math.sign(zz - z) * 0.07, y + (y > w.y ? 0.07 : 0)));
    const sh = new THREE.Shape([
      new THREE.Vector2(outer[0].x, w.ground + 0.38),
      ...outer,
      new THREE.Vector2(outer[outer.length - 1].x, w.ground + 0.38),
    ]);
    sh.holes.push(new THREE.Path([new THREE.Vector2(notch[0][0], w.ground + 0.37), ...notch.map(([zz, y]) => new THREE.Vector2(zz, y)), new THREE.Vector2(notch[notch.length - 1][0], w.ground + 0.37)]));
    for (const side of [-1, 1]) {
      const flare = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 1 });
      flare.rotateY(-Math.PI / 2).translate(side > 0 ? half + 0.05 : -half, 0, 0);
      k.add("dark", flare.toNonIndexed());
      // The wheel well liner behind the opening.
      k.box("dark", [0.02, r + 0.2, r * 2 + 0.3], [side * (w.x - w.tireHalf - 0.08), w.y + 0.12, z], 0.005);
    }
  }
  k.sides((side) => k.box("dark", [0.03, 0.1, F - R - w.r * 2 - 0.62], [side * (half + 0.015), up(0.42), (F + R) / 2], 0.01));
  k.box("dark", [half * 2 + 0.02, 0.12, 0.12], [0, up(0.46), zNose - 0.04], 0.02);
  k.box("dark", [half * 2 + 0.02, 0.14, 0.12], [0, up(0.5), zTail + 0.04], 0.02);
  k.box("dark", [half * 2 - 0.2, 0.05, zNose - zTail - 0.4], [0, up(0.38), (zNose + zTail) / 2], 0.01);

  // ---- Wiper, mirrors, door buttons, the charge port ----
  const wy = up(top(zWs + 0.02)) + 0.02;
  k.add("dark", place(plate(1.45, 0.022, 0.02, 0.008), [0.05, wy, zWs + 0.02], [-Math.PI / 2 + 0.3, 0, 0.04]));
  k.sides((side) => {
    const mz = zWs - 0.15,
      my = belt + 0.12,
      mx = upperSideX(s, mz, my);
    k.add("dark", rounded([0.16, 0.08, 0.1], [side * (mx + 0.09), up(my), mz], 0.02));
    k.add("mirror", rounded([0.13, 0.06, 0.005], [side * (mx + 0.09), up(my), mz - 0.052], 0.01));
    for (const z of [zB - 0.12, zRearDoor + 0.12]) k.box("dark", [0.006, 0.02, 0.05], [side * (upperSideX(s, z, belt + 0.03) + 0.003), up(belt + 0.03), z], 0.003);
  });
  k.box("gap", [0.004, 0.12, 0.16], [half + 0.001, up(1.0), zTail + 0.45], 0.002);

  // ---- The bed (the vault cover slides over it: CybertruckExtras.tsx) ----
  const bedFloor = up(0.86);
  k.box("dark", [half * 2 - 0.16, 0.03, s.zBed - zTail - 0.06], [0, bedFloor, (s.zBed + zTail) / 2], 0.005);
  k.box("dark", [half * 2 - 0.14, s.tailH - 0.88, 0.04], [0, up((s.tailH + 0.86) / 2), s.zBed], 0.005);
  k.sides((side) => k.box("dark", [0.03, s.tailH - 0.9, s.zBed - zTail - 0.1], [side * (half - 0.09), up((s.tailH + 0.88) / 2 + 0.02), (s.zBed + zTail) / 2], 0.005));

  // ---- The cabin ----
  const floorY = up(0.62),
    seatY = up(0.74),
    dashZ = zWs - 0.3,
    dashY = up(belt + 0.04),
    seatZ = zB + 0.3,
    rearZ = zB - 0.55,
    innerX = half - 0.16;
  k.driverSeat({
    pelvis: [0.38, seatY + 0.07, seatZ - 0.06],
    wheel: [0.38, dashY - 0.02, dashZ - 0.3],
    tilt: -0.35,
    radius: 0.17,
    lean: -0.32,
    floorDrop: seatY - floorY,
    squircle: true,
  });
  // Seats show through the glass even from far away.
  for (const x of [-0.38, 0.38]) {
    k.add("seat", rounded([0.52, 0.13, 0.54], [x, seatY - 0.06, seatZ], 0.05, [0, 0, 0], fine ? 2 : 1));
    k.add("seat", rounded([0.52, 0.84, 0.14], [x, seatY + 0.36, seatZ - 0.3], 0.07, [-0.2, 0, 0], fine ? 2 : 1));
  }
  k.add("seat", rounded([innerX * 2 - 0.1, 0.13, 0.5], [0, seatY - 0.06, rearZ], 0.05));
  k.add("seat", rounded([innerX * 2 - 0.1, 0.6, 0.14], [0, seatY + 0.26, rearZ - 0.28], 0.06, [-0.14, 0, 0]));
  // Thin dash, flat across, with the vent slot.
  k.add("cabin", rounded([innerX * 2, 0.12, 0.5], [0, dashY - 0.06, dashZ + 0.22], 0.05));
  if (!fine) return;
  k.add("gap", place(plate(innerX * 2 - 0.2, 0.012, 0.01, 0.004), [0, dashY - 0.05, dashZ - 0.03], [Math.PI, 0, 0]));
  k.box("cabin", [innerX * 2, 0.03, dashZ - rearZ + 0.7], [0, floorY, (dashZ + rearZ - 0.5) / 2], 0.01);
  for (const x of [-0.38, 0.38]) {
    k.box("rubber", [0.46, 0.012, 0.52], [x, floorY + 0.02, seatZ + 0.42], 0.02);
    k.box("rubber", [0.5, 0.012, 0.4], [x, floorY + 0.02, rearZ + 0.42], 0.02);
    // Stitched channels down each front seat.
    for (const dx of [-0.1, 0.1]) {
      k.box("gap", [0.006, 0.004, 0.46], [x + dx, seatY + 0.005, seatZ], 0.001);
      k.box("gap", [0.006, 0.66, 0.004], [x + dx, seatY + 0.38, seatZ - 0.22], 0.001, [-0.2, 0, 0]);
    }
  }
  // Rear headrests and the long console with wireless chargers and cupholders.
  // Rear headrests tucked under the sloping roof.
  for (const x of [-0.45, 0, 0.45]) k.add("seat", rounded([0.26, 0.13, 0.09], [x, Math.min(seatY + 0.6, up(top(rearZ - 0.36)) - 0.18), rearZ - 0.33], 0.04));
  const c0 = dashZ - 0.02,
    c1 = seatZ - 0.3;
  k.add("cabin", rounded([0.32, seatY - floorY + 0.06, c0 - c1], [0, (seatY + floorY) / 2 + 0.03, (c0 + c1) / 2], 0.05, [0, 0, 0], 2));
  k.add("gloss", rounded([0.3, 0.012, c0 - c1 - 0.04], [0, seatY + 0.065, (c0 + c1) / 2], 0.01));
  for (const dx of [-0.07, 0.07]) k.add("dark", rounded([0.1, 0.006, 0.17], [dx, seatY + 0.073, c0 - 0.16], 0.01));
  // Door cards with a long armrest strip.
  k.sides((side) => {
    for (const [a, b] of [[zB + 0.05, zWs - 0.15], [zRearDoor + 0.05, zB - 0.05]]) {
      const zm = (a + b) / 2,
        len = Math.abs(b - a);
      const x = side * (innerX + 0.04);
      k.add("cabin", rounded([0.05, 0.42, len - 0.06], [x, seatY + 0.05, zm], 0.02));
      k.add("seat", rounded([0.09, 0.05, len * 0.6], [x - side * 0.06, seatY + 0.2, zm], 0.02));
      k.add("gloss", rounded([0.06, 0.012, 0.14], [x - side * 0.06, seatY + 0.228, zm + len * 0.18], 0.004));
    }
  });
  // Visors and the rear-view mirror under the glass roof.
  const roofY = up(top(zPeak) - 0.08);
  for (const x of [-0.38, 0.38]) k.add("headliner", rounded([0.36, 0.02, 0.16], [x, roofY - 0.05, wsTop + 0.05], 0.01, [-0.32, 0, 0]));
  k.add("dark", rounded([0.22, 0.06, 0.02], [0, roofY - 0.12, wsTop], 0.015));
  k.add("mirror", rounded([0.2, 0.05, 0.005], [0, roofY - 0.12, wsTop - 0.012], 0.012));
}

function quadGeo(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  const g = new THREE.BufferGeometry();
  const pts = [a, b, c, a, c, d];
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(12), 2));
  g.computeVertexNormals();
  // Face up and out: flip if the winding came out facing down.
  if ((g.getAttribute("normal").getY(0) ?? 0) < 0) {
    const flipped = [a, c, b, a, d, c];
    g.setAttribute("position", new THREE.Float32BufferAttribute(flipped.flatMap((p) => [p.x, p.y, p.z]), 3));
    g.computeVertexNormals();
  }
  return g;
}

function triGeo(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, side: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c].flatMap((p) => [p.x, p.y, p.z]), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(6), 2));
  g.computeVertexNormals();
  if (Math.sign(g.getAttribute("normal").getX(0)) !== side) {
    g.setAttribute("position", new THREE.Float32BufferAttribute([a, c, b].flatMap((p) => [p.x, p.y, p.z]), 3));
    g.computeVertexNormals();
  }
  return g;
}
