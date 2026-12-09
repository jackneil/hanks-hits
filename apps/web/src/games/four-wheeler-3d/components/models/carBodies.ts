/**
 * Real-proportioned bodies for the road and trail rides, built in meters.
 *
 * LandVehicleModel draws every ride inside a box stretched to its chassis
 * size. These builders work in plain meters around the chassis center (+Z is
 * the nose) instead, so rounded edges stay round, and LandVehicleModel shrinks
 * the result back into the box. Wheel arches are cut around the real wheel
 * mounts from lib/vehicles.ts, so the tires always sit inside them.
 *
 * Reference proportions (manufacturer spec sheets):
 *   heavy-duty crew-cab pickup  2.0 m tall, belt about 1.35 m, 2.03 m wide
 *   side-by-side (RZR class)    1.87 m tall, 1.63 m wide, 33 cm clearance
 *   mid-engine supercar         1.14 m tall, 2.03 m wide, 12 cm clearance
 *   muscle coupe                1.45 m tall, 1.92 m wide
 */
import * as THREE from "three";
import { detailLevel } from "./realBody";
import { bar, ellipsoid, rounded, type Point } from "./modelGeometry";
import {
  archPoints,
  lathe,
  ramp,
  roundLamp,
  roundLoft,
  sidePanel,
  type ZY,
} from "./shapes";
import type { Buckets } from "./vehicleParts";
import { mudFlap } from "./accessories";
import { parkedPose, tuningFor } from "../../lib/vehicles";

/** Wheel placement for one ride, in meters from the chassis center. */
export type Wheels = {
  x: number;
  fz: number;
  rz: number;
  y: number;
  r: number;
  /** Ground height below the chassis center. */
  ground: number;
  /** Half the tire's width. */
  tireHalf: number;
  /** Rear axle: half track, wheel center height and radius (equal to the front unless set). */
  rx: number;
  ry: number;
  rr: number;
};

export function wheelsOf(id: string, tireHalf = 0.4): Wheels {
  const t = tuningFor(id);
  const pose = parkedPose(t);
  const [x, my, fz] = t.wheelPositions[0];
  const y = my - pose.suspension;
  const [rx, rmy, rz] = t.wheelPositions[2];
  return {
    x,
    fz,
    rz,
    y,
    r: t.wheelRadius,
    ground: y - t.wheelRadius,
    tireHalf: t.wheelRadius * tireHalf,
    rx,
    ry: rmy - pose.suspension,
    rr: t.rearWheelRadius ?? t.wheelRadius,
  };
}

/** Builder helpers that drop meter-space geometry into material buckets. */
/**
 * The driver's seat: where the pelvis sits and where the steering wheel is,
 * in meters. The wheel is drawn on its own (so it can turn) as a ring in the
 * XY plane tipped by `tilt` about X, like TorusGeometry.rotateX(tilt).
 */
export type DriverSeat = {
  pelvis: Point;
  wheel: Point;
  tilt: number;
  radius: number;
  /** Radians the driver's back reclines (negative leans back). */
  lean?: number;
  /** Seat height over the floor where the feet rest; default 0.3. */
  floorDrop?: number;
  /** A rounded-square "squircle" wheel instead of a round one: the Cybertruck. */
  squircle?: boolean;
};

export class MeterKit {
  /** Set by bodies with a cab or cockpit, for the seated driver. */
  seat?: DriverSeat;
  constructor(public b: Buckets) {}
  driverSeat(seat: DriverSeat) {
    this.seat = seat;
  }
  add(key: string, ...g: THREE.BufferGeometry[]) {
    (this.b[key] ??= []).push(...g);
  }
  box(key: string, size: Point, at: Point, radius = 0.01, rot?: Point, segments = 1) {
    size = size.map(Math.abs) as Point;
    if (detailLevel() === 0) {
      // Far away a rounded edge is invisible: a plain 12-triangle box.
      const g = new THREE.BoxGeometry(...size);
      if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
      this.add(key, g.translate(...at));
      return;
    }
    this.add(key, rounded(size, at, Math.min(radius, ...size.map((v) => v / 2 - 0.0005)), rot, segments));
  }
  tube(key: string, a: Point, b: Point, r = 0.02) {
    this.add(key, bar(a, b, r));
  }
  sides(each: (s: number) => void) {
    each(-1);
    each(1);
  }
  /** Black liner over a wheel, from the inner edge of the tire out to the body side. */
  wellLiner(z: number, w: Wheels, arch: number, bottom: number, outer: number) {
    const inner = w.x - w.tireHalf - 0.06;
    const band = archPoints(z, w.y, arch - 0.01, 12, bottom).concat(
      archPoints(z, w.y, arch + 0.012, 12, bottom).reverse(),
    );
    this.sides((s) =>
      this.add(
        "dark",
        sidePanel(band, (outer - inner) / 2, 0.004, (s * (outer + inner)) / 2, 1),
      ),
    );
  }
  /** Rectangular lamp: a chrome bezel with the lens set into it. */
  lamp(key: string, size: Point, at: Point, rot?: Point, facing = 1) {
    this.box("chrome", [size[0] + 0.03, size[1] + 0.03, size[2]], [at[0], at[1], at[2] - facing * 0.01], Math.min(size[0], size[1]) * 0.3, rot);
    this.box(key, size, at, Math.min(size[0], size[1]) * 0.35, rot);
  }
}

/** A closed side profile from a bottom line with wheel arches and a top line. */
function profileWithArches(
  w: Wheels,
  arch: number,
  rear: number,
  front: number,
  rocker: number,
  top: ZY[],
  noseBottom = rocker,
  tailBottom = rocker,
): ZY[] {
  const pts: ZY[] = [[rear, tailBottom]];
  for (const z of [w.rz, w.fz]) {
    if (arch > 0 && z - arch > rear && z + arch < front)
      pts.push(...archPoints(z, w.y, arch, 12, rocker));
  }
  pts.push([front, noseBottom]);
  // `top` runs from the nose back to the tail.
  pts.push(...top);
  return pts;
}

// ---------------------------------------------------------------------------
// Pickup
// ---------------------------------------------------------------------------

export type PickupSpec = {
  half: number;
  rocker: number;
  belt: number;
  hood: number;
  roof: number;
  zFront: number;
  zCowl: number;
  zRoofFront: number;
  zCabBack: number;
  zBed: number;
  /** Wheel arch radius, or 0 when the body rides above the tires. */
  arch: number;
};

/**
 * Heavy-duty crew-cab pickup: square shoulders, a tall chrome grille, stacked
 * headlights, a four-door cab with tumblehome glass, and a long box bed.
 */
export function buildPickupBody(k: MeterKit, w: Wheels, s: PickupSpec) {
  const { half, rocker, belt, hood, roof, zFront, zCowl, zRoofFront, zCabBack, zBed, arch } = s;
  const bevel = 0.07;
  // Front clip and cab, one pressed side panel with the front arch cut out.
  const cabProfile = profileWithArches(
    { ...w, rz: -999 },
    arch,
    zCabBack,
    zFront,
    rocker,
    [
      [zFront, hood - 0.05],
      [zFront - 0.05, hood],
      [zCowl + 0.1, hood + 0.035],
      [zCowl - 0.05, belt],
      [zCabBack, belt],
    ],
    rocker + 0.12,
  );
  k.add("paint", sidePanel(cabProfile, half, bevel));
  // Box bed: two side walls with the rear arch cut out, then floor and gate.
  const bedFront = zCabBack - 0.05;
  const bedProfile = profileWithArches(
    { ...w, fz: 999 },
    arch,
    zBed,
    bedFront,
    rocker,
    [
      [bedFront, belt + 0.02],
      [zBed, belt + 0.02],
    ],
  );
  k.sides((side) =>
    k.add("paint", sidePanel(bedProfile, 0.07, 0.035, side * (half - 0.07))),
  );
  // Rail caps along the top of each bed wall.
  k.sides((side) =>
    k.box("dark", [0.15, 0.03, bedFront - zBed - 0.02], [side * (half - 0.07), belt + 0.035, (bedFront + zBed) / 2], 0.012),
  );
  k.box("paint", [half * 2 - 0.12, belt - rocker - 0.08, 0.07], [0, (belt + rocker) / 2 + 0.04, bedFront - 0.02], 0.03);
  k.box("dark", [half * 2 - 0.26, 0.04, bedFront - zBed - 0.1], [0, rocker + 0.3, (bedFront + zBed) / 2], 0.01);
  for (let i = 0; i < 6; i++)
    k.box("dark", [0.03, 0.02, bedFront - zBed - 0.14], [-half + 0.32 + i * ((half * 2 - 0.64) / 5), rocker + 0.33, (bedFront + zBed) / 2], 0.005);
  // Tailgate with a recessed chrome handle.
  k.box("paint", [half * 2 - 0.13, belt - rocker - 0.2, 0.07], [0, (belt + rocker) / 2 + 0.1, zBed + 0.035], 0.03);
  k.box("chrome", [0.26, 0.05, 0.02], [0, belt - 0.1, zBed - 0.002], 0.012);
  k.box("trim", [0.32, 0.16, 0.012], [0, rocker + 0.34, zBed - 0.002], 0.01);
  // Fill behind the arches so the body never looks hollow from the side.
  const xi = w.x - w.tireHalf - 0.05;
  k.add(
    "dark",
    roundLoft([
      [zCabBack - 0.02, xi, rocker + 0.04, belt - 0.03, 0.04],
      [zFront - 0.1, xi, rocker + 0.04, hood - 0.03, 0.04],
    ]),
  );
  k.add("dark", roundLoft([[zBed + 0.1, xi, rocker + 0.04, rocker + 0.3, 0.03], [bedFront, xi, rocker + 0.04, rocker + 0.3, 0.03]]));
  if (arch > 0) {
    k.wellLiner(w.fz, w, arch, rocker, half - 0.02);
    k.wellLiner(w.rz, w, arch, rocker, half - 0.02);
  }
  // Power dome on the hood.
  k.add(
    "paint",
    roundLoft([
      [zCowl + 0.12, half * 0.42, hood - 0.04, hood + 0.06, 0.05, half * 0.36],
      [zFront - 0.25, half * 0.42, hood - 0.04, hood + 0.035, 0.05, half * 0.36],
    ]),
  );
  // Greenhouse: glass with tumblehome, a painted roof, pillars and seams.
  k.add(
    "glass",
    roundLoft([
      [zCabBack + 0.03, half - 0.07, belt - 0.03, roof - 0.05, 0.08, half - 0.17],
      [zRoofFront, half - 0.07, belt - 0.03, roof - 0.05, 0.08, half - 0.17],
      [zCowl - 0.03, half - 0.05, belt - 0.03, belt + 0.01, 0.02, half - 0.07],
    ]),
  );
  k.add(
    "paint",
    roundLoft([
      [zCabBack, half - 0.12, roof - 0.08, roof, 0.05, half - 0.16],
      [zRoofFront + 0.06, half - 0.12, roof - 0.08, roof, 0.05, half - 0.16],
    ]),
  );
  const zB = (zCabBack + zRoofFront) / 2 + 0.05;
  k.sides((side) => {
    k.tube("paint", [side * (half - 0.06), belt, zCowl - 0.04], [side * (half - 0.15), roof - 0.05, zRoofFront + 0.03], 0.045);
    k.tube("paint", [side * (half - 0.06), belt, zB], [side * (half - 0.15), roof - 0.05, zB], 0.05);
    k.tube("paint", [side * (half - 0.065), belt, zCabBack + 0.06], [side * (half - 0.14), roof - 0.05, zCabBack + 0.06], 0.07);
    // Door seams and chrome handles on both doors.
    for (const z of [zCowl - 0.08, zB, zCabBack + 0.04])
      k.box("dark", [0.012, belt - rocker - 0.14, 0.012], [side * (half + 0.001), (belt + rocker) / 2 + 0.03, z], 0.003);
    for (const z of [zB + 0.12, zCabBack + 0.16])
      k.box("chrome", [0.03, 0.035, 0.16], [side * (half + 0.01), belt - 0.12, z], 0.012);
    // Running board under the doors.
    k.box("dark", [0.2, 0.05, zCowl - zCabBack - 0.15], [side * (half + 0.03), rocker - 0.06, (zCowl + zCabBack) / 2 - 0.05], 0.02);
    // Tow mirror on two arms.
    const mz = zCowl - 0.16;
    k.tube("dark", [side * (half - 0.02), belt + 0.04, mz], [side * (half + 0.2), belt + 0.08, mz - 0.02], 0.014);
    k.tube("dark", [side * (half - 0.02), belt + 0.18, mz], [side * (half + 0.2), belt + 0.2, mz - 0.02], 0.014);
    k.box("dark", [0.09, 0.3, 0.17], [side * (half + 0.25), belt + 0.13, mz - 0.03], 0.03);
    k.box("mirror", [0.07, 0.26, 0.01], [side * (half + 0.25), belt + 0.13, mz - 0.12], 0.004);
  });
  // Interior: dash, wheel and two bench rows behind the glass.
  k.box("dark", [half * 2 - 0.2, 0.18, 0.3], [0, belt + 0.02, zCowl - 0.22], 0.05);
  k.driverSeat({
    pelvis: [0.42, belt - 0.2, zB + 0.22],
    wheel: [0.42, belt + 0.12, zCowl - 0.42],
    tilt: -0.5,
    radius: 0.17,
    floorDrop: 0.38,
  });
  for (const z of [zB + 0.25, zCabBack + 0.25]) {
    k.box("seat", [half * 2 - 0.3, 0.14, 0.5], [0, belt - 0.36, z], 0.06);
    k.box("seat", [half * 2 - 0.3, 0.64, 0.14], [0, belt - 0.02, z - 0.22], 0.06, [-0.12, 0, 0]);
  }
  // Front end: tall grille with chrome bars, stacked lamps, big bumper.
  const grilleTop = hood - 0.05,
    grilleBottom = rocker + 0.3;
  const gh = grilleTop - grilleBottom;
  k.box("dark", [half * 1.24, gh, 0.06], [0, (grilleTop + grilleBottom) / 2, zFront + 0.005], 0.02);
  k.box("chrome", [half * 1.3, 0.05, 0.05], [0, grilleTop, zFront + 0.025], 0.02);
  k.box("chrome", [half * 1.3, 0.05, 0.05], [0, grilleBottom, zFront + 0.025], 0.02);
  k.sides((side) => k.box("chrome", [0.05, gh, 0.05], [side * half * 0.64, (grilleTop + grilleBottom) / 2, zFront + 0.025], 0.02));
  for (let i = 1; i < 4; i++)
    k.box("chrome", [half * 1.24, 0.035, 0.035], [0, grilleBottom + (gh * i) / 4, zFront + 0.03], 0.012);
  k.sides((side) => {
    k.lamp("lamp", [0.27, 0.2, 0.05], [side * (half - 0.17), hood - 0.15, zFront + 0.01]);
    k.box("amber", [0.25, 0.05, 0.04], [side * (half - 0.17), hood - 0.29, zFront + 0.015], 0.015);
    // Fog lamps down in the bumper.
    const fog = roundLamp(0.05, [side * (half - 0.28), rocker + 0.13, zFront + 0.12]);
    k.add("chrome", fog.bezel);
    k.add("lamp", fog.lens);
    // Tall tail lamps on the bed corners.
    k.box("red", [0.07, 0.44, 0.06], [side * (half - 0.04), belt - 0.25, zBed - 0.015], 0.02);
    k.box("trim", [0.05, 0.08, 0.04], [side * (half - 0.04), belt - 0.36, zBed - 0.03], 0.01);
  });
  // Bumpers: chrome faces, black lower lips and a step pad at the back.
  k.box("chrome", [half * 2 + 0.02, 0.26, 0.2], [0, rocker + 0.12, zFront + 0.08], 0.06, undefined, 2);
  k.box("dark", [half * 1.6, 0.1, 0.18], [0, rocker - 0.04, zFront + 0.04], 0.03);
  k.box("chrome", [half * 2, 0.22, 0.18], [0, rocker + 0.06, zBed - 0.09], 0.05, undefined, 2);
  k.box("dark", [0.5, 0.025, 0.12], [0, rocker + 0.17, zBed - 0.1], 0.01);
  // Mud flaps behind every wheel, hung off the bumper and rocker.
  if (arch > 0)
    k.sides((side) => {
      mudFlap(k, side * w.x, rocker + 0.06, w.rz - w.r - 0.16, 0.36, 0.34);
      mudFlap(k, side * w.x, rocker + 0.02, w.fz - w.r - 0.14, 0.32, 0.28, false);
    });
  // Frame, axles and the exhaust under the truck.
  k.sides((side) =>
    k.box("frame", [0.12, 0.2, zFront - zBed - 0.3], [side * 0.46, rocker - 0.02, (zFront + zBed) / 2], 0.02),
  );
  for (const z of [w.fz, w.rz]) k.tube("metal", [-w.x + 0.1, w.y, z], [w.x - 0.1, w.y, z], 0.06);
  k.add("metal", ellipsoid([0.17, 0.15, 0.15], [0, w.y, w.rz + 0.06]));
  k.add("metal", ellipsoid([0.13, 0.12, 0.12], [0, w.y, w.fz - 0.06]));
  k.tube("metal", [0, w.y + 0.02, w.fz - 0.2], [0, w.y + 0.02, w.rz + 0.2], 0.045);
  k.tube("metal", [0.35, rocker - 0.05, zCabBack], [0.55, rocker - 0.06, zBed + 0.05], 0.04);
  k.add("chrome", lathe([[0.04, 0], [0.05, -0.1], [0.045, -0.11]], [0.55, rocker - 0.06, zBed + 0.05], "z", 12));
}

// ---------------------------------------------------------------------------
// Coupes: supercar, stock car, muscle car
// ---------------------------------------------------------------------------

export type CoupeSpec = {
  half: number;
  rocker: number;
  zFront: number;
  zRear: number;
  arch: number;
  /** Top line from the nose back to the tail. */
  top: ZY[];
  noseBottom: number;
  tailBottom: number;
  /** Greenhouse sections, [z, halfWidth, bottom, top, radius, topHalfWidth]. */
  cabin: number[][];
  /** Painted roof panel sections. */
  roof: number[][];
  /** Plan taper: how narrow the nose and tail get (0 is straight). */
  noseTaper: number;
  tailTaper: number;
  /** Upper body leans in by this much at the beltline (tumblehome). */
  lean: number;
  belt: number;
};

/** The shared coupe shell: pressed sides with arches, a greenhouse and a roof. */
export function buildCoupeShell(k: MeterKit, w: Wheels, s: CoupeSpec) {
  const profile = profileWithArches(w, s.arch, s.zRear, s.zFront, s.rocker, s.top, s.noseBottom, s.tailBottom);
  const len = s.zFront - s.zRear;
  const warp = (x: number, y: number, z: number) => {
    // Taper only ahead of the front wheel and behind the rear one, so the
    // arches stay round and the tires stay covered.
    const nose = ramp(Math.max(s.zFront - len * 0.16, w.fz + s.arch * 0.9), s.zFront, z) * s.noseTaper;
    const tail = ramp(Math.min(s.zRear + len * 0.12, w.rz - s.arch * 0.9), s.zRear, z) * s.tailTaper;
    const lean = ramp(s.belt - 0.25, s.belt + 0.05, y) * s.lean;
    // A gentle barrel to the sides, fullest at the waist.
    const barrel = 1 - Math.pow((y - (s.rocker + s.belt) / 2) / (s.belt - s.rocker + 0.3), 2) * 0.12;
    return x * (1 - nose - tail - lean) * barrel;
  };
  k.add("paint", sidePanel(profile, s.half, 0.09, 0, 4, warp));
  k.add("glass", roundLoft(s.cabin));
  k.add("paint", roundLoft(s.roof));
  // Fill behind the arches and the wheel-well liners.
  const xi = w.x - w.tireHalf - 0.05;
  const archTop = w.y + s.arch * 0.85;
  k.add(
    "dark",
    roundLoft([
      [s.zRear + 0.25, xi * 0.9, s.rocker + 0.03, s.tailBottom + 0.14, 0.03],
      [w.rz, xi, s.rocker + 0.03, archTop, 0.04],
      [w.fz, xi, s.rocker + 0.03, archTop, 0.04],
      [s.zFront - 0.3, xi * 0.85, s.rocker + 0.03, s.noseBottom + 0.12, 0.03],
    ]),
  );
  if (s.arch > 0) {
    k.wellLiner(w.fz, w, s.arch, s.rocker, s.half * (1 - s.noseTaper) - 0.08);
    k.wellLiner(w.rz, w, s.arch, s.rocker, s.half * (1 - s.tailTaper) - 0.08);
  }
}

/** Interior bits seen through the glass: two buckets, a dash and a wheel. */
function cockpit(k: MeterKit, seatY: number, seatZ: number, dashZ: number, spread = 0.38, lean = -0.55) {
  k.sides((side) => {
    k.box("seat", [0.46, 0.12, 0.5], [side * spread, seatY, seatZ], 0.05);
    k.box("seat", [0.46, 0.62, 0.13], [side * spread, seatY + 0.32, seatZ - 0.27], 0.06, [-0.25, 0, 0]);
  });
  k.box("dark", [spread * 2 + 0.5, 0.16, 0.34], [0, seatY + 0.36, dashZ], 0.05);
  k.driverSeat({
    pelvis: [spread, seatY + 0.07, seatZ - 0.08],
    wheel: [spread, seatY + 0.42, dashZ - 0.25],
    tilt: -0.45,
    radius: 0.16,
    lean,
    floorDrop: 0.2,
  });
}

/**
 * Mid-engine supercar (Huracan / Aventador class): a knife-low pointed nose
 * with slim slanted headlamps, a steep raked windshield flowing into a short
 * roof, a fastback engine cover, big side scoops, wide rear haunches, a rear
 * wing and a finned diffuser. About 1.15 m tall and 2 m wide.
 */
export function buildSupercarBody(k: MeterKit, w: Wheels) {
  const g = w.ground;
  const up = (h: number) => g + h;
  const zF = w.fz + 0.95,
    zR = w.rz - 0.95;
  const belt = up(0.86);
  const cowl = 0.8;
  buildCoupeShell(k, w, {
    half: 0.99,
    rocker: up(0.13),
    zFront: zF,
    zRear: zR,
    arch: w.r + 0.05,
    belt,
    noseBottom: up(0.12),
    tailBottom: up(0.24),
    top: [
      [zF, up(0.3)],
      [zF - 0.1, up(0.45)],
      [zF - 0.5, up(0.66)],
      [w.fz, up(0.79)],
      [cowl + 0.15, up(0.81)],
      [cowl, up(0.84)],
      [-1.0, belt],
      [-1.15, up(0.92)],
      [zR + 0.3, up(0.97)],
      [zR + 0.04, up(0.98)],
      [zR, up(0.9)],
      [zR - 0.02, up(0.52)],
    ],
    cabin: [
      [-1.2, 0.62, belt - 0.03, up(0.95), 0.05, 0.46],
      [-0.6, 0.8, belt - 0.03, up(1.12), 0.14, 0.56],
      [0.0, 0.82, belt - 0.03, up(1.14), 0.14, 0.58],
      [cowl + 0.02, 0.86, up(0.8), up(0.86), 0.03, 0.82],
    ],
    roof: [
      [-0.62, 0.52, up(1.07), up(1.135), 0.05, 0.48],
      [-0.02, 0.54, up(1.09), up(1.155), 0.05, 0.5],
    ],
    noseTaper: 0.15,
    tailTaper: 0.03,
    lean: 0.06,
  });
  k.sides((side) => {
    // A-pillar and a big scoop behind the door, framed by a painted blade.
    k.tube("paint", [side * 0.84, belt, cowl], [side * 0.58, up(1.12), 0.0], 0.03);
    k.box("dark", [0.03, 0.3, 0.6], [side * 0.955, up(0.55), w.rz + 0.75], 0.02, [0, 0, 0]);
    k.box("paint", [0.04, 0.05, 0.7], [side * 0.965, up(0.72), w.rz + 0.75], 0.02, [0.15, 0, 0]);
    // Slim slanted headlamps along the top of the nose, with a dark intake below.
    k.lamp("lamp", [0.46, 0.05, 0.24], [side * 0.54, up(0.585), zF - 0.36], [-0.42, side * 0.3, side * 0.05]);
    k.box("dark", [0.42, 0.12, 0.08], [side * 0.52, up(0.24), zF - 0.06], 0.04, [0, side * 0.3, 0]);
    // Thin tail light bars across the back.
    k.box("red", [0.55, 0.035, 0.04], [side * 0.5, up(0.84), zR - 0.005], 0.015);
    k.box("red", [0.04, 0.16, 0.04], [side * 0.8, up(0.76), zR + 0.02], 0.015);
    // Mirror on a stalk off the door.
    k.tube("dark", [side * 0.82, belt + 0.02, 0.6], [side * 0.98, belt + 0.08, 0.55], 0.016);
    k.box("paint", [0.13, 0.08, 0.15], [side * 1.03, belt + 0.09, 0.53], 0.035);
    // Wing struts.
    k.box("dark", [0.04, 0.2, 0.12], [side * 0.5, up(1.06), zR + 0.3], 0.015);
  });
  // Center intake and splitter.
  k.box("dark", [1.05, 0.11, 0.025], [0, up(0.235), zF - 0.012], 0.01);
  for (let i = 0; i < 4; i++)
    k.box("frame", [1.0, 0.012, 0.02], [0, up(0.2) + i * 0.025, zF - 0.002], 0.004);
  k.box("dark", [1.55, 0.022, 0.16], [0, up(0.1), zF - 0.07], 0.008);
  // Engine cover louvres behind the glass.
  for (let i = 0; i < 5; i++)
    k.box("dark", [0.8, 0.018, 0.05], [0, up(0.965), -1.35 - i * 0.13], 0.008);
  // Rear wing, diffuser with fins and quad tips.
  k.box("dark", [1.75, 0.03, 0.3], [0, up(1.17), zR + 0.28], 0.012, [-0.08, 0, 0]);
  k.box("dark", [1.6, 0.2, 0.3], [0, up(0.3), zR + 0.12], 0.04);
  for (let i = 0; i < 7; i++)
    k.box("dark", [0.02, 0.16, 0.3], [-0.6 + i * 0.2, up(0.22), zR + 0.1], 0.005);
  for (const x of [-0.16, -0.06, 0.06, 0.16])
    k.add("chrome", lathe([[0.04, 0], [0.045, -0.08], [0.036, -0.09]], [x, up(0.44), zR + 0.03], "z", 12));
  cockpit(k, up(0.24), -0.35, 0.45, 0.36, -0.72);
}

/** Front-engine coupe: long hood, upright windshield, short deck. */
function frontEngineCoupe(k: MeterKit, w: Wheels, o: { roofH: number; beltH: number; hoodH: number; deckH: number; frontOver: number; rearOver: number; half: number; lean?: number; seatH?: number }) {
  const up = (h: number) => w.ground + h;
  const zF = w.fz + o.frontOver,
    zR = w.rz - o.rearOver;
  const belt = up(o.beltH);
  const cowl = w.fz - 1.35,
    roofFront = cowl - 0.6,
    roofBack = roofFront - 1.05,
    deckStart = roofBack - 0.55;
  buildCoupeShell(k, w, {
    half: o.half,
    rocker: up(0.18),
    zFront: zF,
    zRear: zR,
    arch: w.r + 0.06,
    belt,
    noseBottom: up(0.24),
    tailBottom: up(0.28),
    top: [
      [zF, up(o.hoodH - 0.2)],
      [zF - 0.06, up(o.hoodH - 0.04)],
      [zF - 0.4, up(o.hoodH)],
      [cowl, up(o.hoodH + 0.06)],
      [cowl - 0.1, belt],
      [deckStart, belt],
      [deckStart - 0.3, up(o.deckH)],
      [zR + 0.08, up(o.deckH)],
      [zR, up(o.deckH - 0.08)],
    ],
    cabin: [
      [deckStart + 0.02, o.half - 0.1, belt - 0.03, belt + 0.02, 0.03, o.half - 0.14],
      [roofBack, o.half - 0.1, belt - 0.03, up(o.roofH) - 0.03, 0.12, o.half - 0.28],
      [roofFront, o.half - 0.1, belt - 0.03, up(o.roofH) - 0.03, 0.12, o.half - 0.28],
      [cowl - 0.05, o.half - 0.08, belt - 0.03, belt + 0.02, 0.03, o.half - 0.12],
    ],
    roof: [
      [roofBack - 0.04, o.half - 0.26, up(o.roofH) - 0.07, up(o.roofH), 0.05, o.half - 0.3],
      [roofFront + 0.04, o.half - 0.26, up(o.roofH) - 0.07, up(o.roofH), 0.05, o.half - 0.3],
    ],
    noseTaper: 0.06,
    tailTaper: 0.04,
    lean: 0.04,
  });
  k.sides((side) => {
    k.tube("paint", [side * (o.half - 0.1), belt, cowl - 0.04], [side * (o.half - 0.29), up(o.roofH) - 0.07, roofFront + 0.02], 0.04);
    k.tube("paint", [side * (o.half - 0.12), belt, deckStart + 0.06], [side * (o.half - 0.3), up(o.roofH) - 0.09, roofBack - 0.02], 0.06);
    k.box("dark", [0.012, belt - up(0.3), 0.012], [side * (o.half * 0.985), (belt + up(0.3)) / 2, cowl - 0.05], 0.003);
    k.box("dark", [0.012, belt - up(0.3), 0.012], [side * (o.half * 0.985), (belt + up(0.3)) / 2, roofBack - 0.1], 0.003);
    k.box("chrome", [0.025, 0.03, 0.14], [side * (o.half * 0.99), belt - 0.08, roofBack + 0.05], 0.01);
    k.tube("dark", [side * (o.half - 0.08), belt + 0.03, cowl - 0.12], [side * (o.half + 0.06), belt + 0.06, cowl - 0.14], 0.015);
    k.box("paint", [0.1, 0.09, 0.16], [side * (o.half + 0.08), belt + 0.08, cowl - 0.16], 0.03);
  });
  cockpit(k, up(o.seatH ?? 0.38), roofBack + 0.4, cowl - 0.2, o.half * 0.42, o.lean);
  return { zF, zR, up, belt, cowl };
}

/** Muscle coupe: twin round headlamps in a wide grille, chrome bumpers, hood scoop. */
export function buildMuscleBody(k: MeterKit, w: Wheels) {
  const { zF, zR, up, cowl } = frontEngineCoupe(k, w, { roofH: 1.4, beltH: 0.98, hoodH: 0.92, deckH: 0.98, frontOver: 0.55, rearOver: 0.62, half: 0.95, lean: -0.3, seatH: 0.44 });
  k.box("dark", [1.5, 0.3, 0.06], [0, up(0.68), zF + 0.0], 0.03);
  for (let i = 0; i < 3; i++) k.box("chrome", [1.48, 0.02, 0.02], [0, up(0.6) + i * 0.08, zF + 0.03], 0.006);
  k.sides((side) => {
    for (const x of [0.5, 0.7]) {
      const l = roundLamp(0.075, [side * x, up(0.7), zF + 0.03]);
      k.add("chrome", l.bezel);
      k.add("lamp", l.lens);
    }
    k.box("red", [0.55, 0.12, 0.04], [side * 0.45, up(0.85), zR - 0.005], 0.02);
    k.add("chrome", lathe([[0.05, 0], [0.06, -0.12], [0.05, -0.13]], [side * 0.55, up(0.28), zR + 0.02], "z", 12));
  });
  k.box("chrome", [1.94, 0.13, 0.12], [0, up(0.42), zF + 0.04], 0.05, undefined, 2);
  k.box("chrome", [1.94, 0.13, 0.12], [0, up(0.45), zR - 0.03], 0.05, undefined, 2);
  // Shaker scoop through the hood.
  k.add("dark", roundLoft([[cowl + 0.5, 0.22, up(0.9), up(1.05), 0.05, 0.18], [cowl + 0.95, 0.22, up(0.9), up(1.0), 0.05, 0.18]]));
}

/** Stock car: low and wide, splitter, big rear spoiler, roof flaps. */
export function buildStockCarBody(k: MeterKit, w: Wheels) {
  const { zF, zR, up } = frontEngineCoupe(k, w, { roofH: 1.28, beltH: 0.9, hoodH: 0.86, deckH: 0.9, frontOver: 0.6, rearOver: 0.55, half: 0.95 });
  k.box("dark", [1.8, 0.05, 0.25], [0, up(0.16), zF - 0.05], 0.015);
  k.box("dark", [1.3, 0.16, 0.04], [0, up(0.38), zF + 0.01], 0.03);
  k.sides((side) => {
    // Headlight decals: race cars run stickers, not glass.
    k.box("lamp", [0.34, 0.08, 0.02], [side * 0.56, up(0.58), zF + 0.004], 0.03);
    k.box("red", [0.45, 0.08, 0.03], [side * 0.5, up(0.84), zR + 0.01], 0.02);
  });
  k.box("dark", [1.82, 0.22, 0.025], [0, up(1.02), zR + 0.06], 0.008, [-0.3, 0, 0]);
  k.box("dark", [0.5, 0.012, 0.35], [0, up(1.29), -0.6], 0.004);
  k.add("chrome", lathe([[0.05, 0], [0.055, 0.2]], [0.97, up(0.25), -0.4], "x", 12));
}

// ---------------------------------------------------------------------------
// Side-by-side
// ---------------------------------------------------------------------------

/** Rings along a shock, standing in for the coil spring. */
export function coilRings(a: Point, b: Point, radius: number, turns: number) {
  const from = new THREE.Vector3(...a),
    to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
  const rings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < turns; i++) {
    const at = from.clone().addScaledVector(dir, (i + 0.5) / turns);
    rings.push(
      new THREE.TorusGeometry(radius, radius * 0.2, 4, 10)
        .applyQuaternion(q)
        .translate(at.x, at.y, at.z)
        .toNonIndexed(),
    );
  }
  return rings;
}
