/**
 * The road cars on smooth real-car surfaces (realBody.ts), each built to its
 * factory numbers. Heights below are from the ground, z from the chassis
 * center (+Z is the nose).
 *
 *   car                         length  width  height  wheelbase  tire r
 *   Lamborghini Huracan EVO     4.52    1.93   1.165   2.62       0.34
 *   Dodge Challenger (2015-23)  5.03    1.92   1.45    2.95       0.35
 *   Chevrolet Camaro Cup car    4.90    1.99   1.29    2.79       0.34
 *
 * Every body is one pressed skin with real wheel openings, a glass canopy
 * set into body-color pillars, hairline door gaps, and the lamps, grilles,
 * intakes, mirrors and exhausts that make each one itself.
 */
import * as THREE from "three";
import { bar, rounded, type Point } from "./modelGeometry";
import { lathe } from "./shapes";
import type { MeterKit, Wheels } from "./carBodies";
import { carCabin, type CabinSpec } from "./cabinInteriors";
import {
  archLip,
  archLiner,
  band,
  BodySurface,
  detailLevel,
  endCap,
  facingBox,
  place,
  plate,
  sideGap,
  sidePatch,
  U,
  smooth,
  type Arch,
} from "./realBody";

/** Real dimensions, for the tests and the dimension table above. */
export const REAL_CAR_SIZES: Record<string, { length: number; width: number; height: number; wheelbase: number }> = {
  lambo: { length: 4.52, width: 1.93, height: 1.165, wheelbase: 2.62 },
  muscle: { length: 5.03, width: 1.92, height: 1.45, wheelbase: 2.95 },
  racecar: { length: 4.9, width: 1.99, height: 1.29, wheelbase: 2.79 },
};

/** A wheel opening sized off the tire. */
function archFor(w: Wheels, z: number, r: number, square = 2.2, gap = 0.05): Arch {
  return { z, y: w.y - 0.02, a: r + gap, b: r + gap + 0.02, n: square, xIn: w.x - w.tireHalf - 0.05 };
}

/** Side glass between two stations, framed by a gloss strip at the bottom. */
function sideGlass(k: MeterKit, g: BodySurface, z0: number, z1: number, top = U.corner + 0.03, bottom = U.bottom - 0.02, key = "glass") {
  for (const side of [-1, 1]) k.add(key, sidePatch(g, z0, z1, top, bottom, side, { offset: -0.004 }));
}

/** The cabin (cabinInteriors.ts): buckets, dash, console, door cards. */
function buckets(
  k: MeterKit,
  seatY: number,
  seatZ: number,
  dashZ: number,
  spread: number,
  lean: number,
  cab: Pick<CabinSpec, "floorY" | "innerX" | "frontDoor" | "console"> & Partial<CabinSpec>,
) {
  carCabin(k, {
    seatY: seatY + 0.07,
    seatX: spread,
    seatZ,
    dashZ,
    dashY: seatY + 0.47,
    wheelRadius: 0.17,
    wheelTilt: -0.45,
    lean,
    ...cab,
  });
}

// ---------------------------------------------------------------------------
// Lamborghini Huracan EVO
// ---------------------------------------------------------------------------

/**
 * Knife-low wedge: a pointed nose with slim Y headlamps, a hood sunk between
 * the front fenders, a cab-forward canopy peaking at 1.165 m, big side
 * intakes behind the doors, wide rear haunches, a louvred engine cover, a
 * ducktail, hexagon tail lamps, a black mesh tail and twin center exhausts.
 */
export function buildHuracanBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const F = w.fz,
    R = w.rz;
  const zNose = F + 1.0,
    zTail = R - 0.9;
  const body = new BodySurface([
    { z: zNose, y0: up(0.14), y1: up(0.35), wb: 0.74, ws: 0.76, wt: 0.7, ys: up(0.28), rb: 0.05, rt: 0.08 },
    { z: zNose - 0.08, y0: up(0.11), y1: up(0.47), wb: 0.86, ws: 0.88, wt: 0.8, ys: up(0.38), rb: 0.05, rt: 0.1 },
    { z: zNose - 0.32, y0: up(0.11), y1: up(0.6), wb: 0.92, ws: 0.94, wt: 0.85, ys: up(0.47), rb: 0.05, rt: 0.12, crown: -0.03 },
    { z: F, y0: up(0.12), y1: up(0.71), wb: 0.93, ws: 0.95, wt: 0.85, ys: up(0.52), rb: 0.05, rt: 0.14, crown: -0.06 },
    { z: F - 0.55, y0: up(0.12), y1: up(0.77), wb: 0.92, ws: 0.94, wt: 0.82, ys: up(0.53), rb: 0.05, rt: 0.14, crown: -0.05 },
    { z: 0.0, y0: up(0.12), y1: up(0.8), wb: 0.9, ws: 0.925, wt: 0.78, ys: up(0.53), rb: 0.05, rt: 0.12, crown: -0.02, bulge: -0.02 },
    { z: R + 0.6, y0: up(0.13), y1: up(0.87), wb: 0.93, ws: 0.962, wt: 0.84, ys: up(0.6), rb: 0.05, rt: 0.15, crown: -0.03 },
    { z: R, y0: up(0.14), y1: up(0.93), wb: 0.94, ws: 0.965, wt: 0.86, ys: up(0.64), rb: 0.05, rt: 0.15, crown: -0.02 },
    { z: zTail + 0.25, y0: up(0.2), y1: up(0.96), wb: 0.9, ws: 0.93, wt: 0.84, ys: up(0.68), rb: 0.05, rt: 0.1 },
    { z: zTail, y0: up(0.27), y1: up(0.94), wb: 0.82, ws: 0.85, wt: 0.79, ys: up(0.7), rb: 0.04, rt: 0.05 },
  ], undefined, undefined, (p) => {
    // A sharp V in plan: the nose corners sweep back from a pointed middle.
    if (p.z > F + 0.25) p.z -= smooth(F + 0.25, zNose, p.z) * 0.3 * Math.pow(Math.min(1, Math.abs(p.x) / 0.95), 1.5);
  });
  const fa = archFor(w, F, w.r, 2.1, 0.06),
    ra = archFor(w, R, w.rr, 2.1, 0.06);
  const arches = [fa, ra];
  const zWs = F - 0.42,
    zDeck = R - 0.52;
  // Hood and nose ahead of the windshield, the deck behind the engine cover.
  k.add("paint", ...band(body, zWs, zNose, 0, U.bottom, { arches }));
  k.add("paint", ...band(body, zTail, zDeck, 0, U.bottom, { arches }));
  // Flanks under the canopy.
  k.add("paint", ...band(body, zDeck, zWs, U.top - 0.02, U.bottom, { arches }));
  k.add("dark", ...band(body, zTail, zNose, U.bottom, 1, { arches }));
  k.add("paint", endCap(body, zNose, 1));
  k.add("gap", endCap(body, zTail, -1));
  for (const a of arches) {
    k.add("dark", ...archLiner(body, a, up(0.12)));
    k.add("paint", ...archLip(body, a, up(0.12), 0.01));
  }
  k.add("cabin", ...band(body, zDeck + 0.05, zWs - 0.05, U.top, U.lower, { offset: -0.05, inside: true }));

  // Canopy: windshield, roof, side glass, the louvred engine cover.
  const c = new BodySurface([
    { z: zWs + 0.05, y0: up(0.72), y1: up(0.775), wb: 0.8, ws: 0.8, wt: 0.77, ys: up(0.725), rb: 0.002, rt: 0.03 },
    { z: zWs - 0.4, y0: up(0.74), y1: up(0.99), wb: 0.8, ws: 0.8, wt: 0.69, ys: up(0.745), rb: 0.002, rt: 0.12 },
    { z: zWs - 0.85, y0: up(0.76), y1: up(1.13), wb: 0.79, ws: 0.79, wt: 0.62, ys: up(0.765), rb: 0.002, rt: 0.14 },
    { z: zWs - 1.15, y0: up(0.78), y1: up(1.165), wb: 0.79, ws: 0.79, wt: 0.6, ys: up(0.785), rb: 0.002, rt: 0.14, crown: 0.015 },
    { z: zWs - 1.5, y0: up(0.81), y1: up(1.12), wb: 0.8, ws: 0.8, wt: 0.62, ys: up(0.815), rb: 0.002, rt: 0.14 },
    { z: R + 0.2, y0: up(0.86), y1: up(1.03), wb: 0.82, ws: 0.82, wt: 0.66, ys: up(0.865), rb: 0.002, rt: 0.12 },
    { z: zDeck, y0: up(0.9), y1: up(0.975), wb: 0.82, ws: 0.82, wt: 0.72, ys: up(0.905), rb: 0.002, rt: 0.05 },
  ]);
  const zRoofF = zWs - 0.85,
    zRoofB = zWs - 1.45;
  k.add("glass", ...band(c, zRoofF + 0.02, zWs + 0.05, 0, U.top - 0.03, { offset: -0.003 }));
  k.add("gloss", ...band(c, zRoofF, zWs + 0.05, U.top - 0.03, U.top, { offset: -0.002 }));
  k.add("paint", ...band(c, zRoofF, zWs + 0.05, U.top, U.corner + 0.04));
  k.add("paint", ...band(c, zRoofB, zRoofF + 0.02, 0, U.corner + 0.04));
  // Engine cover: black slats over the glass, body-color buttresses.
  k.add("gloss", ...band(c, zDeck, zRoofB, 0, U.top));
  k.add("paint", ...band(c, zDeck, zRoofB, U.top, U.bottom));
  for (let i = 0; i < 7; i++) {
    const z = zRoofB - 0.12 - i * 0.16;
    const p = c.point(z, 0);
    k.box("paint", [1.0, 0.012, 0.05], [0, p.y + 0.008, z], 0.006, [0.12, 0, 0]);
  }
  // Door glass and the little fixed quarter light behind it.
  sideGlass(k, c, zRoofB + 0.12, zWs - 0.06);
  k.add("paint", ...band(c, zRoofB - 0.02, zRoofB + 0.12, U.corner + 0.03, U.bottom));
  k.add("paint", ...band(c, zWs - 0.06, zWs + 0.05, U.corner + 0.03, U.bottom));
  k.add("headliner", ...band(c, zRoofB, zRoofF, 0, U.corner, { offset: -0.025, inside: true, nz: 8, nu: 4 }));
  if (detailLevel() === 0) {
    // Far away: the skins plus lamp plates, nothing small.
    k.sides((s) => {
      k.add("lamp", place(plate(0.36, 0.08, 0.03, 0), [s * 0.55, up(0.62), zNose - 0.06]));
      k.add("red", place(plate(0.5, 0.08, 0.03, 0), [s * 0.5, up(0.84), zTail - 0.01]));
    });
    return;
  }

  // Side intakes behind the doors with a body-color blade in front.
  k.sides((s) => {
    k.add("gap", sidePatch(body, R + 0.42, R + 1.02, U.shoulder - 0.02, U.lower - 0.04, s, { offset: -0.012 }));
    for (let i = 0; i < 4; i++) {
      const z = R + 0.5 + i * 0.13;
      const u = body.uAtHeight(z, up(0.5), s);
      k.add("frame", facingBox([0.02, 0.24, 0.02], body.point(z, u), body.normal(z, u), 0.004));
    }
  });
  for (const z of [zWs - 0.06, R + 1.05]) k.add("gap", ...sideGap(body, z, up(0.76), up(0.2)));

  // Nose: slim angular headlamps with the Y daytime light, big black
  // corner intakes with a blade, and the splitter.
  k.sides((s) => {
    const z = zNose - 0.36;
    const u = body.uAtTopX(z, 0.58) * s;
    const p = body.point(z, u),
      n = body.normal(z, u);
    k.add("gloss", facingBox([0.5, 0.13, 0.02], p, n, 0.03, s * 0.22));
    const at = (dx: number, dy: number) => p.clone().addScaledVector(n, 0.01).add(new THREE.Vector3(dx, dy, 0));
    // The Y: a long stroke along the lamp and two short ones splitting off.
    k.add("lamp", facingBox([0.3, 0.018, 0.012], at(s * 0.06, 0.01), n, 0.006, s * 0.22));
    k.add("lamp", facingBox([0.11, 0.016, 0.012], at(-s * 0.13, 0.03), n, 0.006, s * 0.75));
    k.add("lamp", facingBox([0.11, 0.016, 0.012], at(-s * 0.13, -0.01), n, 0.006, -s * 0.35));
    k.add("lens", facingBox([0.52, 0.14, 0.02], p.clone().addScaledVector(n, 0.014), n, 0.03, s * 0.22));
    // Big corner intake with a horizontal blade across it.
    k.add("gap", place(plate(0.5, 0.24, 0.05, 0.08), [s * 0.5, up(0.25), zNose - 0.22], [0, s * 0.5, 0]));
    k.add("paint", place(plate(0.48, 0.025, 0.06, 0.01), [s * 0.5, up(0.26), zNose - 0.2], [0, s * 0.5, s * 0.12]));
  });
  k.add("gap", place(plate(0.7, 0.08, 0.04, 0.03), [0, up(0.23), zNose + 0.005]));
  k.add("dark", place(plate(1.05, 0.025, 0.16, 0.01), [0, up(0.115), zNose - 0.12]));

  // Tail: hexagon lamps, black mesh, diffuser fins and twin center pipes.
  k.add("gap", place(plate(1.5, 0.36, 0.04, 0.05), [0, up(0.6), zTail - 0.01]));
  for (let i = 0; i < 6; i++) k.add("dark", place(plate(1.4, 0.012, 0.02, 0.004), [0, up(0.47) + i * 0.05, zTail - 0.03]));
  k.sides((s) => {
    k.add("red", place(plate(0.5, 0.05, 0.03, 0.02), [s * 0.5, up(0.84), zTail + 0.0], [0, 0, s * 0.04]));
    k.add("red", place(plate(0.05, 0.16, 0.03, 0.02), [s * 0.73, up(0.77), zTail + 0.0], [0, 0, -s * 0.5]));
  });
  k.add("dark", place(plate(1.6, 0.18, 0.3, 0.04), [0, up(0.24), zTail + 0.12]));
  for (let i = 0; i < 7; i++) k.box("dark", [0.02, 0.15, 0.3], [-0.6 + i * 0.2, up(0.2), zTail + 0.1], 0.005);
  k.sides((s) => k.add("chrome", lathe([[0.055, 0], [0.06, -0.1], [0.05, -0.11]], [s * 0.1, up(0.42), zTail + 0.02], "z", 14)));
  // Ducktail lip.
  k.box("paint", [1.5, 0.02, 0.12], [0, up(0.97), zTail + 0.07], 0.01, [0.2, 0, 0]);

  // Mirrors on stalks off the doors.
  k.sides((s) => {
    k.add("gloss", bar([s * 0.8, up(0.82), zWs - 0.1], [s * 0.96, up(0.86), zWs - 0.18], 0.014));
    k.add("paint", rounded([0.16, 0.09, 0.14], [s * 1.0, up(0.88), zWs - 0.2], 0.04));
    k.add("mirror", rounded([0.12, 0.06, 0.01], [s * 1.0, up(0.88), zWs - 0.27], 0.02));
  });
  buckets(k, up(0.3), zWs - 0.95, zWs - 0.25, 0.36, -0.75, { floorY: up(0.17), innerX: 0.74, frontDoor: [zRoofB + 0.12, zWs - 0.08], console: "sport", roofY: up(1.12), roofFrontZ: zRoofF, seatWidth: 0.5 });
}

// ---------------------------------------------------------------------------
// Dodge Challenger
// ---------------------------------------------------------------------------

/**
 * The retro muscle coupe: a long flat hood with a raised center bulge, a
 * wide recessed grille with four round lamps (each in its own halo ring),
 * a short upright greenhouse, a long straight beltline, a full-width tail
 * lamp panel and a chrome fuel filler on the rear quarter.
 */
export function buildChallengerBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const F = w.fz,
    R = w.rz;
  const zNose = F + 0.92,
    zTail = R - 1.16;
  const body = new BodySurface([
    { z: zNose, y0: up(0.28), y1: up(0.74), wb: 0.84, ws: 0.87, wt: 0.82, ys: up(0.62), rb: 0.06, rt: 0.08, crown: 0.01 },
    { z: zNose - 0.1, y0: up(0.2), y1: up(0.82), wb: 0.92, ws: 0.94, wt: 0.89, ys: up(0.7), rb: 0.06, rt: 0.08, crown: 0.02 },
    { z: F, y0: up(0.2), y1: up(0.9), wb: 0.93, ws: 0.955, wt: 0.91, ys: up(0.76), rb: 0.06, rt: 0.08, crown: 0.025 },
    { z: F - 0.8, y0: up(0.2), y1: up(1.0), wb: 0.92, ws: 0.95, wt: 0.89, ys: up(0.8), rb: 0.06, rt: 0.08, crown: 0.02 },
    { z: R + 0.3, y0: up(0.21), y1: up(1.03), wb: 0.93, ws: 0.96, wt: 0.89, ys: up(0.82), rb: 0.06, rt: 0.08, crown: 0.01 },
    { z: R - 0.7, y0: up(0.24), y1: up(1.02), wb: 0.92, ws: 0.95, wt: 0.89, ys: up(0.82), rb: 0.06, rt: 0.06, crown: 0.01 },
    { z: zTail, y0: up(0.32), y1: up(1.0), wb: 0.88, ws: 0.9, wt: 0.86, ys: up(0.8), rb: 0.05, rt: 0.05, crown: 0.01 },
  ], (x, z) => (z > F - 0.8 ? 0.025 * (1 - Math.min(1, Math.max(0, (Math.abs(x) - 0.28) / 0.08))) * Math.min(1, (z - (F - 0.8)) / 0.25) : 0));
  const fa = archFor(w, F, w.r, 2.0, 0.06),
    ra = archFor(w, R, w.rr, 2.0, 0.06);
  const arches = [fa, ra];
  // Measured off a side photo: windshield base 0.78 m behind the front axle,
  // roof from 1.47 m to 2.85 m, the back glass meeting the deck at 3.5 m.
  const zWs = F - 0.8,
    zRoofF = F - 1.47,
    zRoofB = F - 2.8,
    zDeck = F - 3.45;
  k.add("paint", ...band(body, zWs, zNose, 0, U.bottom, { arches }));
  k.add("paint", ...band(body, zTail, zDeck, 0, U.bottom, { arches }));
  k.add("paint", ...band(body, zDeck, zWs, U.top - 0.02, U.bottom, { arches }));
  k.add("dark", ...band(body, zTail, zNose, U.bottom, 1, { arches }));
  k.add("paint", endCap(body, zNose, 1));
  k.add("paint", endCap(body, zTail, -1));
  for (const a of arches) {
    k.add("dark", ...archLiner(body, a, up(0.2)));
    k.add("paint", ...archLip(body, a, up(0.2), 0.012));
  }
  k.add("cabin", ...band(body, zDeck + 0.05, zWs - 0.05, U.top, U.lower, { offset: -0.05, inside: true }));
  const c = new BodySurface([
    { z: zWs + 0.04, y0: up(0.98), y1: up(1.02), wb: 0.85, ws: 0.85, wt: 0.82, ys: up(0.985), rb: 0.002, rt: 0.03 },
    { z: zWs - 0.35, y0: up(0.99), y1: up(1.27), wb: 0.85, ws: 0.85, wt: 0.74, ys: up(0.995), rb: 0.002, rt: 0.1 },
    { z: zRoofF, y0: up(1.0), y1: up(1.44), wb: 0.85, ws: 0.85, wt: 0.68, ys: up(1.005), rb: 0.002, rt: 0.14, crown: 0.025 },
    { z: zRoofB + 0.35, y0: up(1.01), y1: up(1.45), wb: 0.85, ws: 0.85, wt: 0.68, ys: up(1.015), rb: 0.002, rt: 0.14, crown: 0.025 },
    { z: zRoofB - 0.25, y0: up(1.02), y1: up(1.25), wb: 0.85, ws: 0.85, wt: 0.72, ys: up(1.025), rb: 0.002, rt: 0.1 },
    { z: zDeck, y0: up(1.01), y1: up(1.04), wb: 0.85, ws: 0.85, wt: 0.82, ys: up(1.015), rb: 0.002, rt: 0.03 },
  ]);
  k.add("glass", ...band(c, zRoofF + 0.02, zWs + 0.04, 0, U.top - 0.03, { offset: -0.003 }));
  k.add("gloss", ...band(c, zRoofF, zWs + 0.04, U.top - 0.03, U.top, { offset: -0.002 }));
  k.add("paint", ...band(c, zRoofF, zWs + 0.04, U.top, U.corner + 0.04));
  k.add("paint", ...band(c, zRoofB, zRoofF + 0.02, 0, U.corner + 0.04));
  k.add("glass", ...band(c, zDeck, zRoofB - 0.02, 0, U.top - 0.03, { offset: -0.003 }));
  k.add("paint", ...band(c, zDeck, zRoofB, U.top - 0.03, U.corner + 0.04));
  // The long side window, chrome-framed, and the thick C-pillar behind it.
  sideGlass(k, c, zRoofB - 0.05, zWs - 0.12);
  k.add("paint", ...band(c, zDeck, zRoofB - 0.05, U.corner + 0.03, U.bottom));
  k.add("gloss", ...band(c, zWs - 0.12, zWs + 0.04, U.corner + 0.03, U.bottom));
  k.add("chrome", ...band(c, zRoofB - 0.05, zWs - 0.06, U.corner + 0.03, U.corner + 0.04, { offset: 0.002 }));
  k.add("headliner", ...band(c, zRoofB, zRoofF, 0, U.corner, { offset: -0.025, inside: true, nz: 8, nu: 4 }));
  if (detailLevel() === 0) {
    // Far away: the skins plus lamp plates, nothing small.
    k.sides((s) => {
      k.add("lamp", place(plate(0.36, 0.08, 0.03, 0), [s * 0.55, up(0.62), zNose - 0.06]));
      k.add("red", place(plate(0.5, 0.08, 0.03, 0), [s * 0.5, up(0.84), zTail - 0.01]));
    });
    return;
  }
  k.add("gap", ...sideGap(body, zWs - 0.12, up(0.96), up(0.24)));
  k.add("gap", ...sideGap(body, F - 2.45, up(1.0), up(0.26)));
  // The B-pillar between the door glass and the rear quarter glass.
  k.add("gloss", ...band(c, F - 2.5, F - 2.42, U.corner + 0.03, U.bottom, { offset: 0.001 }));
  // Wide recessed grille with four round lamps in halo rings.
  const gy = up(0.7);
  k.add("gap", place(plate(1.6, 0.3, 0.05, 0.05), [0, gy, zNose + 0.005]));
  for (let i = 0; i < 4; i++) k.add("dark", place(plate(1.0, 0.012, 0.03, 0.004), [0, gy - 0.1 + i * 0.065, zNose + 0.02]));
  k.sides((s) => {
    for (const x of [0.5, 0.68]) {
      k.add("chrome", lathe([[0.075, 0], [0.08, 0.02], [0.065, 0.035]], [s * x, gy, zNose - 0.005], "z", 20));
      k.add("lamp", new THREE.TorusGeometry(0.068, 0.006, 6, 24).translate(s * x, gy, zNose + 0.03).toNonIndexed());
      k.add("lens", lathe([[0.065, 0.03], [0.04, 0.045], [0, 0.05]], [s * x, gy, zNose - 0.005], "z", 20));
    }
    // Full-width tail lamp panel (two halves with the light ring look).
    k.add("red", place(plate(0.8, 0.14, 0.03, 0.03), [s * 0.43, up(0.86), zTail - 0.01]));
    k.add("chrome", lathe([[0.05, 0], [0.06, -0.12], [0.052, -0.13]], [s * 0.5, up(0.3), zTail + 0.04], "z", 14));
    k.add("chrome", lathe([[0.05, 0], [0.06, -0.12], [0.052, -0.13]], [s * 0.38, up(0.3), zTail + 0.04], "z", 14));
    // Mirrors.
    k.add("paint", rounded([0.16, 0.1, 0.14], [s * 0.96, up(1.09), zWs - 0.18], 0.035));
    k.add("mirror", rounded([0.12, 0.07, 0.01], [s * 0.96, up(1.09), zWs - 0.25], 0.02));
    // Door handle.
    const z = F - 2.25;
    const u = body.uAtHeight(z, up(0.92), s);
    k.add("chrome", facingBox([0.16, 0.03, 0.02], body.point(z, u), body.normal(z, u), 0.012));
  });
  // Chrome fuel filler on the passenger rear quarter, bumpers.
  k.add("chrome", lathe([[0.07, 0], [0.075, 0.015], [0.06, 0.02]], [-0.94, up(0.86), R + 0.35], "x", 18).rotateY(Math.PI));
  k.add("dark", place(plate(1.7, 0.12, 0.12, 0.04), [0, up(0.32), zNose - 0.02]));
  k.add("dark", place(plate(1.7, 0.14, 0.12, 0.04), [0, up(0.36), zTail + 0.02]));
  buckets(k, up(0.38), F - 2.05, zWs - 0.2, 0.4, -0.35, { floorY: up(0.22), innerX: 0.8, frontDoor: [F - 2.42, zWs - 0.14], rearSeatZ: F - 2.95, console: "sport", roofY: up(1.41), roofFrontZ: zRoofF });
  // Shaker-style hood scoop.
  k.add("gloss", rounded([0.44, 0.08, 0.5], [0, up(1.0), zWs + 0.55], 0.04));
}

// ---------------------------------------------------------------------------
// Chevrolet Camaro NASCAR Cup car (Next Gen)
// ---------------------------------------------------------------------------

/**
 * The Next Gen Cup car: a Camaro-shaped composite body, low and wide, a big
 * splitter, sticker headlights, side skirts, a tall rear spoiler, a roof
 * with two roof flaps and the NACA duct, single center-lock wheels and the
 * side exhaust out the right-hand rocker.
 */
export function buildCupCarBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const F = w.fz,
    R = w.rz;
  const zNose = F + 1.0,
    zTail = R - 1.1;
  const body = new BodySurface([
    { z: zNose, y0: up(0.12), y1: up(0.6), wb: 0.9, ws: 0.92, wt: 0.84, ys: up(0.45), rb: 0.03, rt: 0.12 },
    { z: zNose - 0.12, y0: up(0.1), y1: up(0.74), wb: 0.96, ws: 0.98, wt: 0.9, ys: up(0.55), rb: 0.03, rt: 0.12, crown: 0.01 },
    { z: F, y0: up(0.1), y1: up(0.84), wb: 0.97, ws: 0.99, wt: 0.92, ys: up(0.6), rb: 0.03, rt: 0.1, crown: 0.02 },
    { z: F - 1.0, y0: up(0.1), y1: up(0.88), wb: 0.95, ws: 0.975, wt: 0.88, ys: up(0.6), rb: 0.03, rt: 0.1, crown: 0.01 },
    { z: R + 0.2, y0: up(0.1), y1: up(0.92), wb: 0.97, ws: 0.99, wt: 0.9, ys: up(0.62), rb: 0.03, rt: 0.1 },
    { z: zTail, y0: up(0.18), y1: up(0.93), wb: 0.94, ws: 0.96, wt: 0.9, ys: up(0.65), rb: 0.03, rt: 0.06 },
  ]);
  const fa = archFor(w, F, w.r, 2.0, 0.04),
    ra = archFor(w, R, w.rr, 2.0, 0.04);
  const arches = [fa, ra];
  const zWs = F - 0.95,
    zRoofF = zWs - 0.8,
    zRoofB = zRoofF - 0.75,
    zDeck = zRoofB - 0.6;
  k.add("paint", ...band(body, zWs, zNose, 0, U.bottom, { arches }));
  k.add("paint", ...band(body, zTail, zDeck, 0, U.bottom, { arches }));
  k.add("paint", ...band(body, zDeck, zWs, U.top - 0.02, U.bottom, { arches }));
  k.add("dark", ...band(body, zTail, zNose, U.bottom, 1, { arches }));
  k.add("paint", endCap(body, zNose, 1));
  k.add("paint", endCap(body, zTail, -1));
  for (const a of arches) k.add("dark", ...archLiner(body, a, up(0.1)));
  k.add("cabin", ...band(body, zDeck + 0.05, zWs - 0.05, U.top, U.lower, { offset: -0.05, inside: true }));
  const c = new BodySurface([
    { z: zWs + 0.04, y0: up(0.84), y1: up(0.88), wb: 0.85, ws: 0.85, wt: 0.82, ys: up(0.845), rb: 0.002, rt: 0.03 },
    { z: zRoofF, y0: up(0.86), y1: up(1.27), wb: 0.85, ws: 0.85, wt: 0.66, ys: up(0.865), rb: 0.002, rt: 0.12, crown: 0.02 },
    { z: zRoofB, y0: up(0.88), y1: up(1.27), wb: 0.86, ws: 0.86, wt: 0.66, ys: up(0.885), rb: 0.002, rt: 0.12, crown: 0.02 },
    { z: zDeck, y0: up(0.9), y1: up(0.93), wb: 0.86, ws: 0.86, wt: 0.82, ys: up(0.905), rb: 0.002, rt: 0.03 },
  ]);
  k.add("glass", ...band(c, zRoofF + 0.02, zWs + 0.04, 0, U.top - 0.03, { offset: -0.003 }));
  k.add("paint", ...band(c, zRoofF, zWs + 0.04, U.top - 0.03, U.corner + 0.04));
  k.add("paint", ...band(c, zRoofB, zRoofF + 0.02, 0, U.corner + 0.04));
  k.add("glass", ...band(c, zDeck, zRoofB - 0.02, 0, U.top - 0.03, { offset: -0.003 }));
  k.add("paint", ...band(c, zDeck, zRoofB, U.top - 0.03, U.corner + 0.04));
  // Race cars run window nets, not door glass: open side, a small vent window.
  sideGlass(k, c, zRoofB - 0.02, zWs - 0.2, U.corner + 0.03, U.bottom - 0.02, "glass");
  k.add("paint", ...band(c, zDeck, zRoofB - 0.02, U.corner + 0.03, U.bottom));
  k.add("paint", ...band(c, zWs - 0.2, zWs + 0.04, U.corner + 0.03, U.bottom));
  k.add("headliner", ...band(c, zRoofB, zRoofF, 0, U.corner, { offset: -0.025, inside: true, nz: 8, nu: 4 }));
  if (detailLevel() === 0) {
    // Far away: the skins plus lamp plates, nothing small.
    k.sides((s) => {
      k.add("lamp", place(plate(0.36, 0.08, 0.03, 0), [s * 0.55, up(0.62), zNose - 0.06]));
      k.add("red", place(plate(0.5, 0.08, 0.03, 0), [s * 0.5, up(0.84), zTail - 0.01]));
    });
    return;
  }
  // Roof flaps and the NACA duct.
  k.add("gloss", place(plate(0.36, 0.5, 0.008, 0.02), [0, up(1.29), (zRoofF + zRoofB) / 2], [-Math.PI / 2, 0, 0]));
  // Sticker headlights and grille.
  k.sides((s) => {
    const z = zNose - 0.06;
    const u = body.uAtTopX(z, 0.62) * s;
    k.add("lamp", facingBox([0.34, 0.08, 0.004], body.point(z, u), body.normal(z, u), 0.03, s * 0.08));
    k.add("red", place(plate(0.5, 0.08, 0.02, 0.02), [s * 0.5, up(0.84), zTail - 0.005]));
  });
  k.add("gap", place(plate(1.1, 0.16, 0.03, 0.04), [0, up(0.36), zNose + 0.004]));
  // Splitter, skirts and the tall spoiler.
  k.add("dark", place(plate(1.9, 0.025, 0.3, 0.02), [0, up(0.07), zNose - 0.08]));
  k.sides((s) => k.box("dark", [0.06, 0.08, zNose - zTail - 1.7], [s * 0.98, up(0.12), (zNose + zTail) / 2], 0.02));
  k.add("gloss", place(plate(1.85, 0.22, 0.02, 0.01), [0, up(1.02), zTail + 0.06], [-0.35, 0, 0]));
  k.sides((s) => k.box("gloss", [0.02, 0.18, 0.3], [s * 0.92, up(1.0), zTail + 0.15], 0.005));
  // Side exhaust out the right rocker.
  k.add("chrome", lathe([[0.05, 0], [0.055, 0.2]], [-0.99, up(0.2), R + 1.1], "x", 14));
  buckets(k, up(0.28), zRoofB + 0.3, zWs - 0.2, 0.3, -0.5, { floorY: up(0.14), innerX: 0.82, frontDoor: [zRoofB + 0.05, zWs - 0.22], console: "none", roofY: up(1.25), roofFrontZ: zRoofF });
}

export type { Point };
