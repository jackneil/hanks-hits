/**
 * Ford F-250 Super Duty, 2023+ crew cab with the 6.75 ft box, built to the
 * factory numbers on one smooth surface (realBody.ts).
 *
 * Reference (Ford spec sheet, 2024 F-250 SRW crew cab short box 4x4):
 *   overall length      250.0 in   6.35 m
 *   wheelbase           159.7 in   4.06 m
 *   width (no mirrors)   80.0 in   2.03 m   (with tow mirrors 105.9 in, 2.69 m)
 *   height               81.6 in   2.07 m
 *   front / rear track   68.3 in   1.73 m
 *   front overhang       ~37 in    0.94 m   rear overhang ~53 in, 1.34 m
 *   bed (inside)         81.9 in   2.08 m   load floor ~36 in, 0.92 m
 *   tires (Tremor)       35 in     radius 0.45 m
 *
 * Design cues, front to back: a tall flat face; a huge grille spanning the
 * whole nose with two heavy horizontal bars, the top one running into the
 * headlamps; tall headlamps with a C-clamp LED signature; a chrome steel
 * bumper with fog lamps and a black air dam; a long tall hood with a raised
 * power dome; squared-off wheel openings with a rolled lip; a fender vent
 * behind the front wheel; four doors with a dropped sill at the front of the
 * front door glass; huge two-arm tow mirrors; a black B-pillar; a body-color
 * roof rail; a deep box with tall sides; vertical tail lamps on the bed
 * corners; SUPER DUTY stamped across the tailgate; a chrome step bumper
 * with a hitch receiver; running boards; solid axles and leaf springs.
 */
import * as THREE from "three";
import { bar, ellipsoid, rounded, type Point } from "./modelGeometry";
import { lathe } from "./shapes";
import { carCabin } from "./cabinInteriors";
import type { MeterKit, Wheels } from "./carBodies";
import {
  archLip,
  archLiner,
  band,
  BodySurface,
  endCap,
  facingBox,
  detailLevel,
  outlinePlate,
  fineDetail,
  place,
  plate,
  ribbon,
  sideGap,
  sideLine,
  sidePatch,
  smooth,
  U,
  type Arch,
} from "./realBody";

/** The real truck, in meters, for tests and the dimension table. */
export const F250_REAL = {
  length: 6.35,
  width: 2.03,
  height: 2.07,
  wheelbase: 4.06,
  track: 1.73,
  mirrorWidth: 2.69,
} as const;

/**
 * Trim looks: "xlt" has the chrome bumper (the common work-truck look);
 * "sport" has the body-color bumper of the Tremor/sport packages.
 */
export type F250Trim = "xlt" | "sport";

export function buildF250Body(k: MeterKit, w: Wheels, trim: F250Trim = "xlt") {
  const up = (h: number) => w.ground + h;
  const F = w.fz,
    R = w.rz;
  // Stations along the truck (meters, +Z forward).
  const zBumper = F + 0.94;
  const zFace = F + 0.86;
  const zCowl = F - 0.78;
  const zDoorF = F - 0.84;
  const zB = F - 1.97;
  const zCab = R + 0.93;
  const zBedF = zCab - 0.04;
  const zGate = R - 1.27;
  const zRoofF = F - 1.42;
  const belt = up(1.47);
  // The Super Duty's dropped sill at the front corner of the front door glass.
  const sill = (z: number) => belt - 0.085 * smooth(zDoorF - 0.42, zDoorF - 0.3, z) * (1 - smooth(zDoorF - 0.02, zDoorF + 0.03, z));

  // ---------------------------------------------------------------- body --
  const half = 1.015;
  const cabHalf = 0.995;
  const dip = (z: number) => belt - sill(z);
  const body = new BodySurface(
    [
      { z: zFace, y0: up(0.76), y1: up(1.452), wb: 0.95, ws: 0.975, wt: 0.94, ys: up(1.3), rb: 0.03, rt: 0.018, crown: 0.012 },
      { z: zFace - 0.05, y0: up(0.62), y1: up(1.458), wb: 1.0, ws: half, wt: 0.968, ys: up(1.3), rb: 0.05, rt: 0.06, crown: 0.016, bulge: 0.01 },
      { z: zFace - 0.1, y0: up(0.56), y1: up(1.46), wb: 1.0, ws: half, wt: 0.968, ys: up(1.3), rb: 0.05, rt: 0.065, crown: 0.018, bulge: 0.01 },
      { z: F, y0: up(0.56), y1: up(1.465), wb: 1.0, ws: half, wt: 0.968, ys: up(1.3), rb: 0.05, rt: 0.065, crown: 0.02, bulge: 0.01 },
      { z: zCowl + 0.12, y0: up(0.56), y1: up(1.47), wb: 0.995, ws: 1.01, wt: 0.962, ys: up(1.3), rb: 0.055, rt: 0.065, crown: 0.02, bulge: 0.01 },
      { z: zDoorF + 0.02, y0: up(0.56), y1: up(1.47), wb: 0.985, ws: cabHalf, wt: 0.952, ys: up(1.3), rb: 0.06, rt: 0.06, crown: 0, bulge: 0.01 },
      { z: zCab, y0: up(0.56), y1: up(1.47), wb: 0.985, ws: cabHalf, wt: 0.952, ys: up(1.3), rb: 0.06, rt: 0.06, crown: 0, bulge: 0.01 },
    ],
    // Power dome: a raised center plateau with two crisp ridges along its
    // shoulders, running out to the sharp leading edge over the grille.
    (x, z) => {
      if (z < zCowl - 0.02) return 0;
      const ax = Math.abs(x);
      const plateau = 1 - smooth(0.36, 0.44, ax);
      const ridge = Math.exp(-Math.pow((ax - 0.42) / 0.022, 2));
      const along = smooth(zCowl - 0.02, zCowl + 0.2, z) * (1 - smooth(zFace - 0.12, zFace - 0.005, z) * 0.4);
      return (0.03 * plateau + 0.014 * ridge) * along;
    },
    (s, z) => {
      s.y1 -= dip(z);
    },
  );
  const frontArch: Arch = { z: F + 0.02, y: up(0.5), a: 0.6, b: 0.55, n: 3.2, xIn: w.x - w.tireHalf - 0.07 };
  const rearArch: Arch = { z: R, y: up(0.5), a: 0.6, b: 0.55, n: 3.2, xIn: w.x - w.tireHalf - 0.07 };
  const arches = [frontArch];
  // Hood and front fenders: everything ahead of the cowl.
  k.add("paint", ...band(body, zCowl, zFace, 0, U.bottom, { arches }));
  // Cab sides below the glass (the cab top is the open cabin).
  k.add("paint", ...band(body, zCab, zCowl, U.top, U.bottom, { arches }));
  k.add("dark", ...band(body, zCab, zFace, U.bottom, 1, { arches }));
  k.add("paint", endCap(body, zFace, 1));
  k.add("dark", endCap(body, zCab, -1));
  // Inner door cards, so the far door is not see-through from outside.
  k.add("cabin", ...band(body, zCab + 0.03, zCowl - 0.02, U.top, U.lower, { offset: -0.045, inside: true }));
  k.add("dark", ...archLiner(body, frontArch, up(0.56)));
  k.add("paint", ...archLip(body, frontArch, up(0.56), 0.014));

  // Shut lines: hood along the fender tops and across the cowl, the doors.
  const hoodLine = (z: number) => body.uAtTopX(z, 0.885);
  for (const side of [-1, 1]) {
    const pts: [number, number][] = [];
    for (let z = zCowl + 0.03; z <= zFace - 0.005; z += 0.06) pts.push([z, side * Math.abs(hoodLine(z))]);
    pts.push([zFace - 0.004, side * Math.abs(hoodLine(zFace - 0.004))]);
    k.add("gap", ribbon(body, pts, 0.008));
  }
  {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) pts.push([zCowl + 0.03, -0.17 + (0.34 * i) / 16]);
    k.add("gap", ribbon(body, pts, 0.008));
  }
  for (const z of [zDoorF, zB + 0.06, zB - 0.06, zCab + 0.08])
    k.add("gap", ...sideGap(body, z, sill(z) - 0.012, up(0.6)));
  k.add("gap", ...sideLine(body, zCab + 0.08, zDoorF, up(0.6)));

  // ---------------------------------------------------------- greenhouse --
  const g = new BodySurface([
    { z: zCowl + 0.04, y0: up(1.44), y1: up(1.478), wb: 0.935, ws: 0.935, wt: 0.905, ys: up(1.444), rb: 0.002, rt: 0.02 },
    { z: zCowl - 0.2, y0: up(1.44), y1: up(1.64), wb: 0.935, ws: 0.935, wt: 0.89, ys: up(1.444), rb: 0.002, rt: 0.04 },
    { z: zRoofF + 0.18, y0: up(1.44), y1: up(1.93), wb: 0.935, ws: 0.935, wt: 0.865, ys: up(1.444), rb: 0.002, rt: 0.07 },
    { z: zRoofF, y0: up(1.44), y1: up(2.0), wb: 0.935, ws: 0.935, wt: 0.85, ys: up(1.444), rb: 0.002, rt: 0.11, crown: 0.016 },
    { z: zRoofF - 0.3, y0: up(1.44), y1: up(2.022), wb: 0.935, ws: 0.935, wt: 0.845, ys: up(1.444), rb: 0.002, rt: 0.11, crown: 0.018 },
    { z: zCab + 0.1, y0: up(1.44), y1: up(2.018), wb: 0.935, ws: 0.935, wt: 0.845, ys: up(1.444), rb: 0.002, rt: 0.11, crown: 0.018 },
    { z: zCab + 0.045, y0: up(1.44), y1: up(1.975), wb: 0.935, ws: 0.935, wt: 0.85, ys: up(1.444), rb: 0.002, rt: 0.06, crown: 0.01 },
    { z: zCab, y0: up(1.44), y1: up(1.5), wb: 0.935, ws: 0.935, wt: 0.86, ys: up(1.444), rb: 0.002, rt: 0.02 },
  ], undefined, (s, z) => {
    s.y0 -= dip(z);
    s.ys -= dip(z);
  });
  // Lower the glass along the sill dip (the surface keys hold the main line).
  const glassBottom = (z: number) => g.uAtHeight(z, sill(z) + 0.02);
  // Roof (paint) and its rounded rails.
  k.add("paint", ...band(g, zCab + 0.045, zRoofF, 0, U.corner + 0.02));
  // Windshield with its black ceramic border.
  k.add("glass", ...band(g, zRoofF + 0.03, zCowl + 0.04, 0, U.top - 0.035, { offset: -0.004 }));
  k.add("gloss", ...band(g, zRoofF + 0.015, zCowl + 0.03, U.top - 0.035, U.top, { offset: -0.003 }));
  k.add("gloss", ...band(g, zRoofF, zRoofF + 0.03, 0, U.top, { offset: -0.003 }));
  k.add("paint", ...band(g, zRoofF, zCowl + 0.04, U.top, U.corner + 0.02));
  // Back window (sliding glass on a crew cab) in a black frame.
  k.add("glass", ...band(g, zCab, zCab + 0.045, 0, U.top - 0.04, { offset: -0.004 }));
  k.add("gloss", ...band(g, zCab, zCab + 0.045, U.top - 0.04, U.corner + 0.02, { offset: -0.002 }));
  k.add("gloss", endCap(g, zCab, -1));
  // Side glass, framed: roof rail above, belt molding below, pillars between.
  const sideBand = (z0: number, z1: number, key: string, offset = 0) => {
    for (const side of [-1, 1]) {
      const n = Math.max(3, Math.round((z1 - z0) / 0.05));
      for (let i = 0; i < n; i++) {
        const a = z0 + ((z1 - z0) * i) / n,
          b = z0 + ((z1 - z0) * (i + 1)) / n;
        const bottom = Math.min(Math.abs(glassBottom((a + b) / 2)), U.bottom - 0.01);
        k.add(key, sidePatch(g, a, b, U.corner + 0.035, bottom, side, { nz: 1, nu: 6, offset }));
        // Black lower frame between the glass and the belt molding.
        k.add("gloss", sidePatch(g, a, b, bottom, U.bottom, side, { nz: 1, nu: 2 }));
      }
    }
  };
  // Roof rail strip above the windows, then the glass in each door.
  k.add("paint", ...band(g, zCab, zCowl + 0.04, U.corner + 0.02, U.corner + 0.035));
  sideBand(zB + 0.07, zDoorF - 0.06, "glass", -0.006);
  sideBand(zCab + 0.12, zB - 0.07, "glass", -0.006);
  // Mirror sail, B-pillar applique and the C-pillar.
  sideBand(zDoorF - 0.06, zCowl + 0.04, "gloss", -0.001);
  sideBand(zB - 0.07, zB + 0.07, "gloss", 0.001);
  sideBand(zCab, zCab + 0.12, "paint");
  // Headliner and pillar trims seen through the glass.
  k.add("headliner", ...band(g, zCab + 0.05, zRoofF - 0.02, 0, U.corner, { offset: -0.03, inside: true, nz: 10, nu: 6 }));
  // Belt molding along the bottom of the glass.
  for (const side of [-1, 1]) {
    const pts: [number, number][] = [];
    for (let z = zCab + 0.005; z <= zDoorF - 0.005; z += 0.05) pts.push([z, body.uAtTopX(z, 0.925) * side]);
    k.add("gloss", ribbon(body, pts, 0.028, 0.004));
  }
  // Cowl panel with the wiper arms resting on it.
  k.box("dark", [1.78, 0.025, 0.11], [0, up(1.468), zCowl + 0.07], 0.01);
  k.sides((s) => k.tube("dark", [s * 0.12 + 0.18, up(1.485), zCowl + 0.07], [s * 0.12 - 0.38, up(1.56), zCowl - 0.06], 0.008));

  // ---------------------------------------------------------------- bed --
  const bed = new BodySurface([
    { z: zGate, y0: up(0.78), y1: up(1.49), wb: 0.99, ws: half, wt: 0.995, ys: up(1.3), rb: 0.06, rt: 0.045, bulge: 0.01 },
    { z: zBedF, y0: up(0.62), y1: up(1.49), wb: 0.99, ws: half, wt: 0.995, ys: up(1.3), rb: 0.06, rt: 0.045, bulge: 0.01 },
  ]);
  const bedArches = [rearArch];
  k.add("paint", ...band(bed, zGate, zBedF, U.top, U.bottom, { arches: bedArches }));
  // Rail caps, then the bed's inner walls, floor and front bulkhead.
  const railIn = bed.uAtTopX(zBedF, 0.87);
  k.add("paint", ...band(bed, zGate, zBedF, Math.abs(railIn), U.top));
  k.add("dark", ...archLiner(bed, rearArch, up(0.62)));
  // Close the bed's front wall face (the slot between cab and box is dark).
  k.box("paint", [1.99, up(1.49) - up(0.64), 0.02], [0, (up(1.49) + up(0.64)) / 2, zBedF - 0.012], 0.01);
  k.box("gap", [1.9, up(1.46) - up(0.6), 0.03], [0, (up(1.46) + up(0.6)) / 2, zCab - 0.015], 0.005);
  k.add("paint", ...archLip(bed, rearArch, up(0.62), 0.014));
  if (detailLevel() === 0) {
    // Far away: the skins, then the face, lamps and bumpers as flat plates
    // (the tailgate is its own part at every distance) (a few thousand triangles, the same few draw calls).
    k.add("chrome", place(plate(1.2, 0.6, 0.05, 0), [0, up(1.08), zFace + 0.02]));
    k.sides((s) => {
      k.add("lamp", place(plate(0.38, 0.4, 0.05, 0), [s * 0.79, up(1.17), zFace + 0.02]));
      k.add("red", place(plate(0.1, 0.45, 0.04, 0), [s * 0.955, up(1.22), zGate - 0.03]));
      k.box("gloss", [0.2, 0.4, 0.13], [s * 1.25, up(1.6), zDoorF - 0.16], 0);
      k.box("dark", [0.2, 0.05, zDoorF - zCab - 0.1], [s * 1.06, up(0.47), (zDoorF + zCab) / 2], 0);
    });
    k.box("chrome", [1.96, 0.14, 0.16], [0, up(0.695), zBumper - 0.06], 0);
    k.box("dark", [1.9, 0.2, 0.2], [0, up(0.52), zBumper - 0.08], 0);
    k.box("chrome", [1.96, 0.22, 0.2], [0, up(0.67), zGate - 0.12], 0);
    k.box("cabin", [1.8, 0.04, 2.0], [0, up(0.93), (zBedF + zGate) / 2], 0);
    return;
  }
  const floorY = up(0.93);
  const bedLen = zBedF - zGate;
  const bedMid = (zBedF + zGate) / 2;
  k.sides((s) => k.box("cabin", [0.035, up(1.48) - floorY, bedLen - 0.06], [s * 0.885, (up(1.48) + floorY) / 2, bedMid], 0.008));
  k.box("cabin", [1.76, 0.03, bedLen - 0.06], [0, floorY, bedMid], 0.008);
  if (fineDetail()) for (let i = 0; i < 9; i++) k.box("cabin", [0.035, 0.018, bedLen - 0.1], [-0.68 + i * 0.17, floorY + 0.022, bedMid], 0.006);
  k.box("cabin", [1.76, up(1.48) - floorY, 0.04], [0, (up(1.48) + floorY) / 2, zBedF - 0.03], 0.008);
  // Wheel tubs inside the bed.
  k.sides((s) => k.box("cabin", [0.26, 0.3, 1.15], [s * 0.76, floorY + 0.15, R], 0.08));
  // Stake pockets on the rail caps.
  k.sides((s) => {
    for (const z of [zBedF - 0.12, zGate + 0.12]) k.box("gap", [0.05, 0.004, 0.08], [s * 0.94, up(1.492), z], 0.002);
  });
  // Fuel door on the driver side, behind the rear wheel.
  k.add("gap", squareGap(bed, R - 0.82, up(1.13), 0.19, 0.19, 1));
  // The tailgate swings down on its own hinge (f250Tailgate below, drawn by
  // BackDoorModel.tsx, lib/backDoors.ts), so the body leaves it out.

  // -------------------------------------------------------------- front --
  frontEnd(k, up, zFace, zBumper, trim === "xlt" ? "chrome" : "paint");
  // SUPER DUTY pressed across the hood's front lip, the way the 2023 wears it.
  if (fineDetail()) stampedLetters(k, "SUPER DUTY", 0.72, 0.032, [0, up(1.428), zFace + 0.004], "paint", 1);

  // --------------------------------------------------------------- rear --
  k.sides((s) => {
    // Tall tail lamps on the bed corners, wrapping onto the sides.
    const x = s * 0.955;
    k.add("chrome", place(plate(0.115, 0.5, 0.03, 0.02), [x, up(1.2), zGate - 0.035]));
    k.add("red", place(plate(0.095, 0.33, 0.03, 0.018), [x, up(1.27), zGate - 0.045]));
    k.add("red", place(plate(0.03, 0.27, 0.02, 0.008), [x - s * 0.022, up(1.27), zGate - 0.058]));
    k.add("lens", place(plate(0.095, 0.1, 0.03, 0.012), [x, up(1.045), zGate - 0.045]));
    k.add("lampOff", place(plate(0.07, 0.07, 0.02, 0.01), [x, up(1.045), zGate - 0.04]));
    k.add("red", facingBox([0.07, 0.09, 0.02], [s * 1.012, up(1.3), zGate + 0.08], new THREE.Vector3(s, 0, 0), 0.008));
    // Red side marker and the amber one up front.
    k.add("amber", facingBox([0.08, 0.035, 0.012], [s * 1.0, up(1.2), zFace - 0.18], new THREE.Vector3(s, 0, 0.35), 0.008));
  });
  // Chrome step bumper with corner steps, a plate recess and the receiver.
  const rb = zGate - 0.12;
  k.add("chrome", place(plate(1.96, 0.22, 0.2, 0.05, 0.03), [0, up(0.67), rb]));
  k.add("gap", place(plate(1.6, 0.03, 0.14, 0.01), [0, up(0.79), rb + 0.04]));
  k.box("rubber", [0.55, 0.02, 0.16], [0, up(0.785), rb + 0.01], 0.006);
  k.sides((s) => k.box("rubber", [0.26, 0.02, 0.14], [s * 0.78, up(0.785), rb + 0.01], 0.006));
  k.add("dark", place(plate(0.34, 0.17, 0.03, 0.01), [0, up(0.66), rb - 0.1]));
  k.box("frame", [0.075, 0.075, 0.3], [0, up(0.5), rb - 0.02], 0.008);
  k.box("frame", [0.5, 0.06, 0.08], [0, up(0.53), rb + 0.12], 0.01);

  // ---------------------------------------------------------- side kit --
  // Tow mirrors: two arms out of the sail to a tall black head.
  k.sides((s) => {
    const mz = zDoorF - 0.12;
    const root = [s * 0.98, up(1.45), mz] as Point;
    for (const dy of [0.0, 0.17]) k.add("gloss", bar([root[0], root[1] + dy, root[2]], [s * 1.2, up(1.48) + dy * 0.8, mz - 0.03], 0.016));
    k.add("gloss", rounded([0.22, 0.42, 0.14], [s * 1.25, up(1.6), mz - 0.04], 0.05));
    k.add("mirror", rounded([0.18, 0.25, 0.01], [s * 1.25, up(1.66), mz - 0.112], 0.02));
    k.add("mirror", rounded([0.18, 0.1, 0.01], [s * 1.25, up(1.46), mz - 0.112], 0.02));
    k.add("amber", rounded([0.012, 0.03, 0.1], [s * 1.345, up(1.66), mz - 0.03], 0.006));
  });
  // Door handles: body-color pulls on a black bezel.
  k.sides((s) => {
    for (const z of [zB + 0.26, zCab + 0.24]) {
      const u = body.uAtHeight(z, up(1.33), s);
      const p = body.point(z, u),
        n = body.normal(z, u);
      k.add("gloss", facingBox([0.2, 0.055, 0.01], p.clone().addScaledVector(n, 0.004), n, 0.02));
      k.add("chrome", facingBox([0.17, 0.035, 0.025], p.clone().addScaledVector(n, 0.016), n, 0.015));
    }
    // Key cylinder on the driver door.
    if (s > 0) {
      const u = body.uAtHeight(zB + 0.42, up(1.33), s);
      k.add("chrome", facingBox([0.025, 0.025, 0.012], body.point(zB + 0.42, u), body.normal(zB + 0.42, u), 0.01));
    }
  });
  // The tall fender vent just behind the front wheel, between the arch and
  // the door, with the engine badge low on the fender below it.
  k.sides((s) => {
    const z = F - 0.7;
    for (const [y, h, key] of [
      [up(1.13), 0.34, "gloss"],
      [up(1.13), 0.3, "gap"],
    ] as const) {
      const u = body.uAtHeight(z, y, s);
      const p = body.point(z, u),
        n = body.normal(z, u);
      k.add(key, facingBox([0.075, h, 0.012], p.clone().addScaledVector(n, key === "gloss" ? 0.003 : 0.008), n, 0.02));
    }
    if (detailLevel() >= 2)
      for (let i = 0; i < 5; i++) {
        const y = up(1.0 + i * 0.065);
        const u = body.uAtHeight(z, y, s);
        k.add("chrome", facingBox([0.07, 0.008, 0.014], body.point(z, u).addScaledVector(body.normal(z, u), 0.012), body.normal(z, u), 0.003));
      }
  });
  // Running boards under the doors.
  k.sides((s) => {
    k.box("dark", [0.2, 0.05, zDoorF - zCab - 0.1], [s * 1.06, up(0.47), (zDoorF + zCab) / 2], 0.025);
    k.box("rubber", [0.17, 0.012, zDoorF - zCab - 0.16], [s * 1.06, up(0.498), (zDoorF + zCab) / 2], 0.005);
    for (const z of [zDoorF - 0.25, zCab + 0.3]) k.box("frame", [0.16, 0.04, 0.05], [s * 0.96, up(0.5), z], 0.01);
  });
  // Antenna on the passenger front fender.
  k.tube("dark", [-0.9, up(1.37), zCowl + 0.25], [-0.9, up(1.75), zCowl + 0.2], 0.004);

  // ------------------------------------------------------------ cabin --
  cabin(k, up, zCowl, zB, zCab);

  // -------------------------------------------------------- underneath --
  if (fineDetail()) chassis(k, w, up, zBumper, zGate);
  else k.sides((s) => k.box("frame", [0.09, 0.22, zBumper - zGate - 0.3], [s * 0.5, up(0.5), (zBumper + zGate) / 2], 0.015));
}

/** A square panel gap (fuel door) on one flank of a surface. */
/**
 * Where the tailgate hinges: its bottom edge, in the middle of the plate.
 * zGate is the back of the bed.
 */
export function f250GateHinge(w: Wheels) {
  const zGate = w.rz - 1.27;
  return { y: w.ground + 0.79, z: zGate - 0.02, top: w.ground + 1.475, zGate };
}

/**
 * The tailgate: a stamped panel with SUPER DUTY pressed across it, the
 * handle and the backup camera. Drawn where it sits closed; the hinge is
 * f250GateHinge.
 */
export function f250Tailgate(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const { zGate } = f250GateHinge(w);
  const gateTop = up(1.475),
    gateBottom = up(0.79);
  const gateH = gateTop - gateBottom;
  k.add("paint", place(plate(1.9, gateH, 0.07, 0.03, 0.012), [0, (gateTop + gateBottom) / 2, zGate - 0.02]));
  k.add("gap", place(plate(1.91, gateH + 0.01, 0.06, 0.03, 0.002), [0, (gateTop + gateBottom) / 2, zGate - 0.012]));
  // The stamped name: a raised band with the letters pressed in it.
  if (fineDetail()) stampedLetters(k, "SUPER DUTY", 1.46, 0.14, [0, up(1.08), zGate - 0.064], "paint");
  // Tailgate handle with the backup camera above it.
  k.add("gloss", place(plate(0.3, 0.07, 0.03, 0.02), [0, up(1.39), zGate - 0.057]));
  k.add("glass", place(plate(0.035, 0.03, 0.02, 0.01), [0, up(1.44), zGate - 0.06]));
}

function squareGap(s: BodySurface, z: number, y: number, wz: number, hy: number, side: number) {
  const pts: [number, number][] = [];
  const corners: [number, number][] = [
    [z - wz / 2, y - hy / 2],
    [z + wz / 2, y - hy / 2],
    [z + wz / 2, y + hy / 2],
    [z - wz / 2, y + hy / 2],
    [z - wz / 2, y - hy / 2],
  ];
  for (let i = 0; i < corners.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const t = j / 4;
      const cz = corners[i][0] + (corners[i + 1][0] - corners[i][0]) * t;
      const cy = corners[i][1] + (corners[i + 1][1] - corners[i][1]) * t;
      pts.push([cz, s.uAtHeight(cz, cy, side)]);
    }
  pts.push([corners[4][0], s.uAtHeight(corners[4][0], corners[4][1], side)]);
  return ribbon(s, pts, 0.006);
}

/**
 * Block capitals pressed into a panel: each letter a few thin strokes, in
 * the dark gap finish so they read as shadowed grooves. `at` is the center.
 */
export function stampedLetters(k: MeterKit, text: string, width: number, height: number, at: Point, key = "gap", facing: 1 | -1 = -1) {
  const glyphs = text.split("");
  const cell = width / glyphs.length;
  const t = height * (key === "paint" ? 0.13 : 0.16);
  const gw = cell * 0.72;
  glyphs.forEach((ch, i) => {
    const cx = at[0] + (-width / 2 + cell * (i + 0.5)) * (facing < 0 ? -1 : 1);
    for (const [x0, y0, x1, y1] of STROKES[ch] ?? []) {
      // Strokes are drawn in a 0..1 box: x across, y up.
      const ax = cx + (x0 - 0.5) * gw * (facing < 0 ? -1 : 1),
        bx = cx + (x1 - 0.5) * gw * (facing < 0 ? -1 : 1);
      const ay = at[1] + (y0 - 0.5) * height,
        by = at[1] + (y1 - 0.5) * height;
      const len = Math.hypot(bx - ax, by - ay) + t;
      // Plain boxes: a pressed letter stroke does not need rounded corners.
      const g = new THREE.BoxGeometry(len, t, key === "paint" ? 0.012 : 0.006).toNonIndexed();
      g.rotateZ(Math.atan2(by - ay, bx - ax));
      g.translate((ax + bx) / 2, (ay + by) / 2, at[2]);
      k.add(key, g);
    }
  });
}
/** Stroke font: [x0, y0, x1, y1] segments in a unit box. */
const STROKES: Record<string, number[][]> = {
  S: [[1, 1, 0, 1], [0, 1, 0, 0.5], [0, 0.5, 1, 0.5], [1, 0.5, 1, 0], [1, 0, 0, 0]],
  U: [[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 1, 1]],
  P: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0.5], [1, 0.5, 0, 0.5]],
  E: [[1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0.5, 0.8, 0.5]],
  R: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0.5], [1, 0.5, 0, 0.5], [0.35, 0.5, 1, 0]],
  D: [[0, 0, 0, 1], [0, 1, 0.7, 1], [0.7, 1, 1, 0.7], [1, 0.7, 1, 0.3], [1, 0.3, 0.7, 0], [0.7, 0, 0, 0]],
  T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  Y: [[0, 1, 0.5, 0.5], [1, 1, 0.5, 0.5], [0.5, 0.5, 0.5, 0]],
  " ": [],
};

/**
 * The 2023 Super Duty face: a tall blunt nose where the grille is about 60%
 * of the front, a deep chrome grille with big slotted openings and the oval
 * on a dark center band, C-clamp headlamps wrapping the corners (a vertical
 * LED bar, the amber turn strip), and a slim chrome bumper over a black
 * lower bumper with fog lamps and tow hooks.
 */
function frontEnd(k: MeterKit, up: (h: number) => number, zFace: number, zBumper: number, bumperFinish: "chrome" | "paint") {
  const lod = detailLevel();
  // The grille stands proud of the nose panel so its depth can show.
  const gz = zFace + 0.078;
  const gTop = up(1.36),
    gBot = up(0.8);
  const gMid = (gTop + gBot) / 2,
    gH = gTop - gBot,
    gW = 1.12;
  // A huge opening with a dark mesh set deep behind it.
  k.add("gap", place(plate(gW, gH, 0.03, 0.02), [0, gMid, gz - 0.07]));
  if (lod >= 1) {
    // Hexagon-style mesh: two crossing sets of slim diagonal webs.
    const step = lod >= 2 ? 0.075 : 0.15;
    for (const dir of [-1, 1])
      for (let x = -gW; x <= gW; x += step) {
        const len = gH / Math.cos(0.55);
        const web = plate(0.014, len, 0.03, 0, 0);
        web.rotateZ(dir * 0.55);
        web.translate(x, gMid, gz - 0.045);
        // Keep only webs whose middle is inside the opening.
        if (Math.abs(x) < gW / 2 + gH * Math.tan(0.55) * 0.5) k.add("gloss", web);
      }
    // Side cheeks hide the web ends at the opening edges.
    k.sides((s) => k.add("gap", place(plate(0.2, gH, 0.06, 0), [s * (gW / 2 + 0.1), gMid, gz - 0.03])));
  }
  // Surround: body-color frame with a thin chrome inner lip.
  for (const y of [gTop + 0.02, gBot - 0.02]) k.add("paint", place(plate(gW + 0.1, 0.05, 0.08, 0.02, 0.015), [0, y, gz - 0.005]));
  k.add("chrome", place(plate(gW + 0.02, 0.012, 0.03, 0.004, 0), [0, gTop - 0.005, gz + 0.03]));
  k.add("chrome", place(plate(gW + 0.02, 0.012, 0.03, 0.004, 0), [0, gBot + 0.005, gz + 0.03]));
  // Two thick bars across the whole opening; the oval sits on the center one.
  k.add("chrome", place(plate(gW + 0.04, 0.06, 0.08, 0.025, 0.015), [0, up(1.27), gz + 0.012]));
  k.add("chrome", place(plate(gW + 0.04, 0.15, 0.09, 0.04, 0.022), [0, up(1.115), gz + 0.012]));
  k.add("chrome", place(plate(gW + 0.04, 0.05, 0.08, 0.02, 0.012), [0, up(0.93), gz + 0.012]));
  // Headlamps: tall units set flush beside the grille. A chrome-gray
  // housing holds dark reflector bowls; the signature is a THIN bright LED
  // line (about 2.5 cm) shaped like a C, its upright running along the
  // grille edge and its arms reaching out along the top and bottom. Clear
  // lens over it all, wrapping round the corner.
  k.sides((s) => {
    const xIn = 0.61,
      xOut = 0.98;
    const y = up(1.1),
      h = 0.54;
    const x = s * ((xIn + xOut) / 2),
      wd = xOut - xIn;
    // Housing, flush with the grille surround, and its dark inner panel.
    k.add("metal", place(plate(wd, h, 0.06, 0.05), [x, y, gz - 0.02]));
    k.add("gloss", place(plate(wd - 0.05, h - 0.06, 0.02, 0.035, 0), [x, y, gz + 0.012]));
    // The C as a thin line. Outline in lamp-local x, where +x points toward
    // the grille (so the upright sits on the inner edge).
    const t = 0.025;
    const r = 0.06;
    const steps = lod >= 2 ? 6 : 2;
    const ox = wd / 2 - 0.025,
      top = h / 2 - 0.03,
      arm = wd * 0.5;
    const C: [number, number][] = [[ox - arm, top]];
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI / 2 - (i / steps) * (Math.PI / 2);
      C.push([ox - r + Math.cos(a) * r, top - r + Math.sin(a) * r]);
    }
    for (let i = 0; i <= steps; i++) {
      const a = -(i / steps) * (Math.PI / 2);
      C.push([ox - r + Math.cos(a) * r, -top + r + Math.sin(a) * r]);
    }
    C.push([ox - arm, -top], [ox - arm, -top + t]);
    for (let i = steps; i >= 0; i--) {
      const a = -(i / steps) * (Math.PI / 2);
      C.push([ox - r + Math.cos(a) * (r - t), -top + r + Math.sin(a) * (r - t)]);
    }
    for (let i = steps; i >= 0; i--) {
      const a = Math.PI / 2 - (i / steps) * (Math.PI / 2);
      C.push([ox - r + Math.cos(a) * (r - t), top - r + Math.sin(a) * (r - t)]);
    }
    C.push([ox - arm, top - t]);
    // Mirror so +x (toward the grille) is -s in the world.
    k.add("lamp", place(outlinePlate(C.map(([cx, cy]) => [-cx * s, cy] as [number, number]), 0.012, 0), [x, y, gz + 0.026]));
    // Two reflector bowls (high and low beam) with chrome rings and the
    // projector lens in each, and the amber turn strip between.
    if (lod >= 1)
      for (const [dy, rr] of [
        [0.09, 0.062],
        [-0.1, 0.058],
      ] as const) {
        const at: Point = [x - s * 0.04, y + dy, gz + 0.03];
        k.add("gloss", lathe([[rr, 0.012], [rr * 0.8, 0], [rr * 0.3, -0.015], [0, -0.016]], at, "z", lod >= 2 ? 18 : 8));
        k.add("chrome", lathe([[rr * 1.04, 0.006], [rr * 1.12, 0.014], [rr * 1.0, 0.018]], at, "z", lod >= 2 ? 18 : 8));
        k.add("lens", lathe([[rr * 0.45, 0.004], [rr * 0.25, 0.016], [0, 0.02]], at, "z", lod >= 2 ? 14 : 6));
      }
    k.add("amber", place(plate(wd * 0.4, 0.022, 0.01, 0.008, 0), [x - s * 0.04, y - 0.005, gz + 0.028]));
    // The housing wraps round the fender corner.
    k.add("metal", place(plate(0.16, h - 0.08, 0.03, 0.02), [s * 0.99, y, gz - 0.09], [0, s * 1.05, 0]));
    k.add("gloss", place(plate(0.12, h - 0.16, 0.01, 0.015, 0), [s * 1.0, y, gz - 0.084], [0, s * 1.05, 0]));
    k.add("amber", place(plate(0.09, 0.02, 0.008, 0.006, 0), [s * 1.003, y + h / 2 - 0.1, gz - 0.078], [0, s * 1.05, 0]));
    // Clear lens over the face.
    if (lod >= 2) k.add("lens", place(plate(wd - 0.01, h - 0.01, 0.012, 0.045), [x, y, gz + 0.04]));
  });
  // Bumper: a big body-color upper with a thin chrome accent strip, a deep
  // black lower with fog lamps, tow hooks and the plate.
  const bz = zBumper - 0.06;
  const bTop = up(0.79),
    bMid = up(0.6);
  const upper = bumperFinish;
  k.add(upper, place(plate(1.98, bTop - bMid, 0.2, 0.05, 0.03), [0, (bTop + bMid) / 2, bz]));
  // A black step pad across the top of a chrome bumper; a thin chrome
  // accent strip on a painted one.
  if (upper === "chrome") k.add("dark", place(plate(1.5, 0.03, 0.1, 0.01, 0), [0, bTop - 0.005, bz + 0.02], [-Math.PI / 2, 0, 0]));
  else k.add("chrome", place(plate(1.8, 0.016, 0.02, 0.006, 0), [0, bTop - 0.035, bz + 0.1]));
  k.sides((s) => {
    const end = rounded([0.16, bTop - bMid, 0.34], [0, 0, 0], 0.05, [0, 0, 0], lod >= 2 ? 3 : 1);
    end.rotateY(s * 0.55).translate(s * 0.985, (bTop + bMid) / 2, bz - 0.14);
    k.add(upper, end);
  });
  k.add("dark", place(plate(1.9, 0.2, 0.22, 0.05, 0.02), [0, up(0.5), bz - 0.02]));
  k.sides((s) => {
    k.add("gap", place(plate(0.22, 0.11, 0.02, 0.03), [s * 0.66, up(0.52), bz + 0.092]));
    k.add("lamp", lathe([[0.038, 0], [0.042, 0.012], [0, 0.02]], [s * 0.62, up(0.52), bz + 0.095], "z", lod >= 2 ? 16 : 8));
    // Tow hooks, painted red like the FX4 ones.
    k.add("red", place(plate(0.05, 0.1, 0.12, 0.02), [s * 0.42, up(0.45), bz + 0.06]));
  });
  k.add("gap", place(plate(0.36, 0.17, 0.02, 0.02), [0, up(0.52), bz + 0.092]));
  k.add("trim", place(plate(0.3, 0.15, 0.01, 0.008), [0, up(0.52), bz + 0.104]));
  k.box("dark", [1.8, 0.14, 0.2], [0, up(0.74), zFace - 0.04], 0.02);
}

/** The crew cab inside: buckets, the big Super Duty console, a rear bench. */
function cabin(k: MeterKit, up: (h: number) => number, zCowl: number, zB: number, zCab: number) {
  carCabin(k, {
    floorY: up(0.68),
    seatY: up(1.08),
    seatX: 0.42,
    seatZ: zB + 0.32,
    dashZ: zCowl - 0.3,
    dashY: up(1.47),
    innerX: 0.9,
    frontDoor: [zB + 0.08, zCowl - 0.1],
    rearDoor: [zCab + 0.1, zB - 0.08],
    rearSeatZ: zCab + 0.42,
    console: "truck",
    wheelRadius: 0.2,
    wheelTilt: -0.45,
    lean: -0.16,
    roofY: up(2.0),
    roofFrontZ: zCowl - 0.62,
  });
}

/** Frame rails, solid axles, leaf springs, exhaust and the spare. */
function chassis(k: MeterKit, w: Wheels, up: (h: number) => number, zBumper: number, zGate: number) {
  k.sides((s) => k.box("frame", [0.09, 0.22, zBumper - zGate - 0.3], [s * 0.5, up(0.5), (zBumper + zGate) / 2], 0.015));
  for (const z of [w.fz, w.rz]) {
    // Solid axle tube and the differential pumpkin.
    k.tube("frame", [-w.x + 0.12, w.y, z], [w.x - 0.12, w.y, z], 0.055);
    k.add("frame", ellipsoid([0.2, 0.17, 0.17], [z === w.fz ? 0.12 : 0, w.y, z]));
    k.sides((s) => {
      // Leaf spring pack (rear) or coil with a shock (front).
      if (z === w.rz) {
        for (let i = 0; i < 4; i++) k.add("frame", rounded([0.07, 0.014, 1.4 - i * 0.18], [s * 0.5, w.y + 0.08 + i * 0.016, z], 0.006));
      } else {
        k.tube("metal", [s * 0.5, w.y + 0.06, z], [s * 0.5, up(0.85), z], 0.035);
      }
      k.tube("metal", [s * 0.55, w.y, z - 0.12], [s * 0.48, up(0.82), z - 0.2], 0.022);
    });
  }
  // Driveshafts.
  k.tube("frame", [0.0, w.y + 0.05, w.fz - 0.15], [0.0, w.y + 0.12, w.fz - 1.4], 0.04);
  k.tube("frame", [0.0, w.y + 0.12, w.fz - 1.4], [0.0, w.y + 0.03, w.rz + 0.15], 0.045);
  // Fuel tank, exhaust and the spare hung under the bed.
  k.box("frame", [0.6, 0.3, 0.9], [-0.25, up(0.52), w.rz + 1.15], 0.04);
  k.tube("metal", [0.32, up(0.42), w.fz - 1.0], [0.6, up(0.42), w.rz - 0.9], 0.05);
  k.add("chrome", lathe([[0.05, 0], [0.06, -0.12], [0.055, -0.13]], [0.6, up(0.42), w.rz - 0.9], "z", 14));
  k.add("rubber", new THREE.TorusGeometry(0.33, 0.12, 8, 20).rotateX(Math.PI / 2).translate(0, up(0.38), zGate + 0.55).toNonIndexed());
}
