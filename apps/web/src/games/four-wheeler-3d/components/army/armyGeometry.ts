/**
 * Military ride models, built from real proportions: hull, tracks with road
 * wheels and side skirts, a turret that swings and a gun that lifts; army
 * trucks with big knobby tires; helicopters with spinning rotors. The jets,
 * the attack helicopter and the patrol boat live in armyCraft.ts.
 *
 * Every model comes back as a few merged geometries per material ("paint"
 * wears the woodland camo, lib/armyCamo.ts), split into moving parts:
 *   body (fixed), turret (yaws about turretAt), gun (pitches about gunAt,
 *   inside the turret), wheels (spin about X), rotors (spin about Y or X).
 * Local frame: +Z forward, +Y up, the ground at y = 0. Built once per type.
 */

import * as THREE from "three";
import { bar, combine, ellipsoid, rounded, type Point } from "../models/modelGeometry";
import { attackHeli, attackJet, fighterJet, patrolBoat } from "./armyCraft";

export type Parts = Record<string, THREE.BufferGeometry>;

export class Bucket {
  private b: Record<string, THREE.BufferGeometry[]> = {};
  add(key: string, ...g: THREE.BufferGeometry[]) {
    (this.b[key] ??= []).push(...g);
  }
  box(key: string, size: Point, at: Point, radius = 0.04, rot?: Point) {
    const s = size.map(Math.abs) as Point;
    this.add(key, rounded(s, at, Math.min(radius, ...s.map((v) => v / 2 - 0.001)), rot ?? [0, 0, 0], 1));
  }
  tube(key: string, a: Point, b: Point, r: number, r2 = r) {
    this.add(key, bar(a, b, r, r2));
  }
  /** A cylinder lying along X (wheels, axles). */
  wheel(key: string, r: number, width: number, at: Point, seg = 18) {
    this.add(key, new THREE.CylinderGeometry(r, r, width, seg).rotateZ(Math.PI / 2).translate(...at));
  }
  ball(key: string, size: Point, at: Point) {
    this.add(key, ellipsoid(size, at));
  }
  build(): Parts {
    return Object.fromEntries(
      Object.entries(this.b)
        .filter(([, l]) => l.length)
        .map(([k, l]) => [k, combine(l)]),
    );
  }
}

export type Rotor = { parts: Parts; at: Point; axis: "y" | "x"; radius: number };

export type ArmyModelParts = {
  body: Parts;
  turret: Parts | null;
  turretAt: Point;
  gun: Parts | null;
  /** Gun pivot, in turret space. */
  gunAt: Point;
  /** Muzzle distance along the gun's +Z from its pivot. */
  muzzle: number;
  /** Resting gun lift, radians (artillery sits a little raised). */
  gunRest: number;
  wheels: { parts: Parts; at: Point[]; radius: number } | null;
  rotors: Rotor[];
  /** Box half sizes for a collider and for shell hits. */
  half: Point;
};

// ---------------------------------------------------------------------------
// Tracked armor
// ---------------------------------------------------------------------------

function tracks(k: Bucket, L: number, W: number, wheelR: number, count: number) {
  const tw = 0.62;
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - tw / 2 - 0.02);
    // The steel track: top run, bottom run, and the curve round each end.
    k.box("rubber", [tw, 0.09, L * 0.8], [x, wheelR * 2 + 0.06, 0], 0.03);
    k.box("rubber", [tw, 0.09, L * 0.74], [x, 0.045, 0], 0.03);
    for (const z of [-1, 1]) {
      k.add(
        "rubber",
        new THREE.CylinderGeometry(wheelR + 0.1, wheelR + 0.1, tw, 16, 1, true, z > 0 ? 0 : Math.PI, Math.PI)
          .rotateZ(Math.PI / 2)
          .translate(x, wheelR + 0.06, z * L * 0.39),
      );
      // Drive sprocket at the back, idler up front.
      k.wheel("dark", wheelR * 0.95, tw * 0.7, [x, wheelR + 0.08, z * L * 0.39]);
    }
    // Track pads: little cleats along the bottom run.
    for (let i = 0; i < Math.round(L * 3.2); i++)
      k.box("dark", [tw + 0.02, 0.05, 0.08], [x, 0.02, -L * 0.37 + (i * L * 0.74) / Math.round(L * 3.2)], 0.01);
    // Road wheels with rubber rims and hubs.
    for (let i = 0; i < count; i++) {
      const z = -L * 0.33 + (i * L * 0.66) / (count - 1);
      k.wheel("rubber", wheelR, tw * 0.8, [x, wheelR + 0.05, z]);
      k.wheel("dark", wheelR * 0.55, tw * 0.84, [x, wheelR + 0.05, z], 10);
    }
    // Return rollers on top.
    for (let i = 0; i < 3; i++)
      k.wheel("dark", 0.1, 0.25, [x, wheelR * 2 - 0.02, -L * 0.25 + i * L * 0.25], 8);
  }
}

function tank(type: string): ArmyModelParts {
  const light = type === "army-lighttank";
  const L = light ? 6.6 : 7.9,
    W = light ? 3.1 : 3.7,
    R = light ? 0.32 : 0.38;
  const body = new Bucket();
  tracks(body, L, W, R, light ? 5 : 7);
  const deck = R * 2 + 0.25;
  // Lower hull between the tracks, the upper hull over the fenders.
  body.box("paint", [W - 1.3, deck - 0.3, L * 0.9], [0, (deck + 0.3) / 2, 0], 0.05);
  body.box("paint", [W + 0.04, 0.5, L * 0.86], [0, deck + 0.25, -L * 0.04], 0.06);
  // Sloped glacis plate, nose and rear plate.
  body.box("paint", [W - 0.2, 0.12, 1.5], [0, deck + 0.05, L * 0.42], 0.03, [0.42, 0, 0]);
  body.box("paint", [W - 1.3, 0.6, 0.12], [0, deck - 0.25, L * 0.47], 0.03, [-0.5, 0, 0]);
  body.box("paint", [W - 0.3, 0.7, 0.14], [0, deck + 0.05, -L * 0.47], 0.03);
  // Side skirts over the top of the tracks.
  for (const s of [-1, 1]) {
    body.box("paint", [0.07, 0.55, L * 0.84], [s * (W / 2 + 0.01), deck - 0.15, 0.05], 0.02);
    // Tow hooks, headlights.
    body.box("dark", [0.2, 0.12, 0.2], [s * (W / 2 - 0.5), deck - 0.4, L * 0.5], 0.02);
    body.box("lamp", [0.22, 0.14, 0.08], [s * (W / 2 - 0.45), deck + 0.35, L * 0.43], 0.03);
    body.box("red", [0.16, 0.1, 0.05], [s * (W / 2 - 0.4), deck + 0.25, -L * 0.48], 0.02);
  }
  // Engine deck: grilles, the exhaust box, a stowage bin.
  for (let i = 0; i < 4; i++)
    body.box("dark", [W - 1.2, 0.04, 0.35], [0, deck + 0.51, -L * 0.22 - i * 0.45], 0.01);
  body.box("frame", [W - 0.8, 0.45, 0.4], [0, deck + 0.35, -L * 0.45], 0.04);
  body.box("dark", [0.7, 0.12, 0.25], [W / 2 - 0.6, deck + 0.5, L * 0.32], 0.02);
  // Driver hatch.
  body.add("paint", new THREE.CylinderGeometry(0.32, 0.32, 0.08, 14).translate(0, deck + 0.52, L * 0.33));

  const turret = new Bucket();
  const tw = light ? 2.3 : 2.95,
    tl = light ? 2.8 : 3.6,
    th = light ? 0.65 : 0.78;
  turret.box("paint", [tw, th, tl], [0, th / 2, -0.15], 0.08);
  // Angled armor cheeks up front.
  for (const s of [-1, 1]) {
    turret.box("paint", [tw * 0.42, th * 0.92, 1.15], [s * tw * 0.27, th / 2, tl / 2 - 0.15], 0.06, [0, -s * 0.38, 0]);
    // Smoke grenade launchers.
    for (let i = 0; i < 3; i++)
      turret.tube("dark", [s * (tw / 2 - 0.1), th * 0.7, tl * 0.25 - i * 0.18], [s * (tw / 2 + 0.12), th * 0.85, tl * 0.25 - i * 0.18 + 0.08], 0.05);
  }
  // Bustle rack at the back with stowed gear.
  turret.box("frame", [tw * 0.95, 0.06, 0.9], [0, th * 0.3, -tl / 2 - 0.55], 0.02);
  for (const s of [-1, 1]) turret.tube("frame", [s * tw * 0.47, th * 0.3, -tl / 2 - 0.1], [s * tw * 0.47, th * 0.75, -tl / 2 - 1], 0.025);
  turret.box("paint", [tw * 0.8, 0.4, 0.6], [0, th * 0.5, -tl / 2 - 0.5], 0.12);
  // Commander's cupola with its sight block, the loader's hatch and MG.
  turret.add("paint", new THREE.CylinderGeometry(0.42, 0.45, 0.28, 16).translate(0.62, th + 0.14, -0.5));
  turret.box("glass", [0.3, 0.12, 0.05], [0.62, th + 0.24, -0.08], 0.02);
  turret.add("paint", new THREE.CylinderGeometry(0.34, 0.34, 0.08, 14).translate(-0.6, th + 0.04, -0.6));
  turret.tube("dark", [-0.6, th + 0.25, -0.4], [-0.6, th + 0.32, 0.6], 0.035);
  turret.box("dark", [0.14, 0.2, 0.3], [-0.6, th + 0.22, -0.45], 0.02);
  // Gunner's sight and two whip antennas.
  turret.box("paint", [0.45, 0.35, 0.5], [-tw * 0.32, th + 0.17, tl * 0.18], 0.05);
  turret.box("glass", [0.35, 0.2, 0.04], [-tw * 0.32, th + 0.2, tl * 0.18 + 0.26], 0.02);
  for (const s of [-1, 1]) turret.tube("dark", [s * tw * 0.4, th, -tl * 0.35], [s * tw * 0.42, th + 2.4, -tl * 0.4], 0.012);

  const gun = new Bucket();
  const bl = light ? 3.9 : 5.1,
    br = light ? 0.08 : 0.1;
  gun.box("paint", [0.95, 0.6, 0.55], [0, 0, 0.15], 0.06);
  gun.tube("paint", [0, 0, 0.3], [0, 0, bl * 0.55], br * 1.35, br * 1.2);
  gun.tube("paint", [0, 0, bl * 0.55], [0, 0, bl], br * 1.05, br);
  gun.tube("paint", [0, 0, bl * 0.62], [0, 0, bl * 0.74], br * 1.6);
  gun.tube("dark", [0, 0, bl - 0.08], [0, 0, bl + 0.06], br * 1.15);
  return {
    body: body.build(),
    turret: turret.build(),
    turretAt: [0, deck + 0.5, -0.3],
    gun: gun.build(),
    gunAt: [0, th * 0.5, tl / 2 + 0.1],
    muzzle: bl + 0.1,
    gunRest: 0,
    wheels: null,
    rotors: [],
    half: [W / 2, (deck + 0.5 + th) / 2, L / 2],
  };
}

function ifv(): ArmyModelParts {
  const L = 6.5,
    W = 3.3,
    R = 0.33;
  const body = new Bucket();
  tracks(body, L, W, R, 6);
  const deck = R * 2 + 0.25;
  body.box("paint", [W - 1.1, deck - 0.3, L * 0.9], [0, (deck + 0.3) / 2, 0], 0.05);
  // A tall boxy hull for the squad in the back.
  body.box("paint", [W + 0.04, 1.1, L * 0.88], [0, deck + 0.55, -L * 0.03], 0.06);
  body.box("paint", [W - 0.2, 0.12, 1.6], [0, deck + 0.4, L * 0.41], 0.03, [0.7, 0, 0]);
  // The rear ramp with its door, vision blocks, side armor tiles.
  body.box("frame", [W * 0.7, 1.0, 0.08], [0, deck + 0.5, -L * 0.48], 0.03);
  body.box("dark", [0.6, 0.85, 0.04], [0, deck + 0.5, -L * 0.485], 0.02);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      body.box("paint", [0.06, 0.5, 1.1], [s * (W / 2 + 0.04), deck + 0.6, -L * 0.3 + i * 1.15], 0.02);
    for (let i = 0; i < 3; i++)
      body.box("glass", [0.04, 0.12, 0.25], [s * (W / 2 + 0.07), deck + 0.95, -L * 0.25 + i * 0.9], 0.01);
    body.box("lamp", [0.2, 0.12, 0.06], [s * (W / 2 - 0.4), deck + 0.75, L * 0.45], 0.02);
  }
  const turret = new Bucket();
  turret.box("paint", [1.9, 0.6, 2.2], [0.35, 0.3, 0], 0.08);
  turret.box("paint", [0.5, 0.5, 1.3], [-0.85, 0.35, -0.2], 0.05); // missile box
  turret.add("dark", new THREE.CylinderGeometry(0.1, 0.1, 1.3, 10).rotateX(Math.PI / 2).translate(-0.85, 0.52, -0.2));
  turret.box("paint", [0.4, 0.3, 0.4], [0.8, 0.75, -0.4], 0.05);
  turret.box("glass", [0.3, 0.15, 0.04], [0.8, 0.8, -0.18], 0.02);
  const gun = new Bucket();
  gun.box("paint", [0.5, 0.4, 0.5], [0, 0, 0.1], 0.05);
  gun.tube("dark", [0, 0, 0.3], [0, 0, 2.6], 0.055, 0.045);
  gun.tube("dark", [0, 0, 2.45], [0, 0, 2.75], 0.07);
  return {
    body: body.build(),
    turret: turret.build(),
    turretAt: [0.2, deck + 1.1, 0.4],
    gun: gun.build(),
    gunAt: [0.35, 0.35, 1.1],
    muzzle: 2.75,
    gunRest: 0,
    wheels: null,
    rotors: [],
    half: [W / 2, 1.4, L / 2],
  };
}

function artillery(): ArmyModelParts {
  const L = 8.6,
    W = 3.4,
    R = 0.34;
  const body = new Bucket();
  tracks(body, L, W, R, 7);
  const deck = R * 2 + 0.25;
  body.box("paint", [W - 1.2, deck - 0.3, L * 0.9], [0, (deck + 0.3) / 2, 0], 0.05);
  body.box("paint", [W + 0.04, 0.55, L * 0.88], [0, deck + 0.27, 0], 0.06);
  body.box("paint", [W - 0.2, 0.12, 1.4], [0, deck + 0.1, L * 0.43], 0.03, [0.5, 0, 0]);
  // Spades folded up at the back.
  body.box("frame", [W * 0.8, 0.6, 0.12], [0, deck - 0.1, -L * 0.48], 0.03, [0.3, 0, 0]);
  const turret = new Bucket();
  turret.box("paint", [3.1, 1.5, 4.4], [0, 0.75, -0.2], 0.1);
  turret.box("frame", [2.8, 0.06, 1.2], [0, 0.4, -2.9], 0.02);
  turret.add("paint", new THREE.CylinderGeometry(0.38, 0.4, 0.25, 14).translate(0.8, 1.6, -0.8));
  turret.tube("dark", [0.8, 1.75, -0.6], [0.8, 1.82, 0.4], 0.03);
  for (const s of [-1, 1]) turret.box("dark", [0.06, 0.9, 1.8], [s * 1.56, 0.8, -0.5], 0.02);
  const gun = new Bucket();
  gun.box("paint", [1.0, 0.8, 0.6], [0, 0, 0.1], 0.06);
  gun.tube("paint", [0, 0, 0.3], [0, 0, 6.6], 0.13, 0.11);
  gun.tube("paint", [0, 0, 1.1], [0, 0, 2.2], 0.2);
  gun.box("dark", [0.42, 0.26, 0.5], [0, 0, 6.8], 0.04); // muzzle brake
  return {
    body: body.build(),
    turret: turret.build(),
    turretAt: [0, deck + 0.55, -0.9],
    gun: gun.build(),
    gunAt: [0, 0.95, 2.0],
    muzzle: 7.0,
    gunRest: 0.22,
    wheels: null,
    rotors: [],
    half: [W / 2, 1.6, L / 2],
  };
}

// ---------------------------------------------------------------------------
// Wheeled
// ---------------------------------------------------------------------------

function wheelSet(r: number, width: number): Parts {
  const w = new Bucket();
  w.wheel("rubber", r, width, [0, 0, 0], 20);
  // Knobby tread blocks.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    w.box("rubber", [width * 0.95, 0.07, r * 0.28], [0, Math.cos(a) * r, Math.sin(a) * r], 0.02, [a, 0, 0]);
  }
  w.wheel("dark", r * 0.55, width * 1.04, [0, 0, 0], 12);
  w.wheel("metal", r * 0.18, width * 1.1, [0, 0, 0], 8);
  return w.build();
}

/** A roof gun ring with a shield and a machine gun (Humvee, MRAP, truck). */
function roofGun(): { turret: Parts; gun: Parts } {
  const t = new Bucket();
  t.add("dark", new THREE.TorusGeometry(0.48, 0.06, 6, 20).rotateX(Math.PI / 2));
  t.box("paint", [1.0, 0.55, 0.06], [0, 0.35, 0.45], 0.02);
  for (const s of [-1, 1]) t.box("paint", [0.06, 0.45, 0.5], [s * 0.5, 0.3, 0.25], 0.02, [0, s * 0.4, 0]);
  t.box("glass", [0.3, 0.2, 0.03], [0, 0.45, 0.47], 0.01);
  const g = new Bucket();
  g.box("dark", [0.16, 0.18, 0.7], [0, 0, 0.1], 0.02);
  g.tube("dark", [0, 0.02, 0.4], [0, 0.02, 1.25], 0.03);
  g.box("dark", [0.2, 0.16, 0.22], [0.15, -0.05, 0.05], 0.02);
  return { turret: t.build(), gun: g.build() };
}

function wheeled(type: string): ArmyModelParts {
  const body = new Bucket();
  let wheels: Point[] = [],
    r = 0.55,
    half: Point = [1.2, 1, 2.5],
    turretAt: Point = [0, 2.2, 0],
    gunAt: Point = [0, 0.55, 0.1],
    muzzle = 1.3;
  const tw = 0.42;
  let turret: Parts | null = null,
    gun: Parts | null = null,
    gunRest = 0;
  if (type === "army-humvee") {
    const W = 2.2,
      L = 4.9;
    r = 0.47;
    wheels = [-1, 1].flatMap((s) => [1.65, -1.65].map((z) => [s * (W / 2 - 0.25), r, z] as Point));
    body.box("frame", [W - 0.6, 0.35, L - 0.4], [0, r + 0.05, 0], 0.03);
    body.box("paint", [W, 0.75, L], [0, r + 0.55, 0], 0.08);
    // Sloped hood with the grille, flat-sided cabin, hard rear deck.
    body.box("paint", [W - 0.05, 0.12, 1.7], [0, r + 0.95, 1.4], 0.04, [0.12, 0, 0]);
    body.box("dark", [W - 0.5, 0.45, 0.06], [0, r + 0.6, L / 2 + 0.01], 0.02);
    for (let i = 0; i < 7; i++) body.box("frame", [0.06, 0.4, 0.07], [-0.6 + i * 0.2, r + 0.6, L / 2 + 0.04], 0.01);
    body.box("paint", [W - 0.1, 0.8, 2.2], [0, r + 1.32, -0.35], 0.06);
    body.box("glass", [W - 0.45, 0.42, 0.05], [0, r + 1.36, 0.77], 0.02, [-0.1, 0, 0]);
    for (const s of [-1, 1]) {
      for (const z of [0.25, -0.75]) body.box("glass", [0.05, 0.36, 0.75], [s * (W / 2 - 0.04), r + 1.4, z], 0.02);
      body.box("lamp", [0.22, 0.14, 0.06], [s * 0.78, r + 0.85, L / 2 + 0.02], 0.03);
      body.box("red", [0.14, 0.1, 0.05], [s * 0.9, r + 0.85, -L / 2 - 0.01], 0.02);
      // Fender flares over the tires.
      body.box("paint", [0.25, 0.08, 1.1], [s * (W / 2 - 0.1), r + 0.62, 1.65], 0.03);
      body.box("paint", [0.25, 0.08, 1.1], [s * (W / 2 - 0.1), r + 0.62, -1.65], 0.03);
    }
    body.box("frame", [0.9, 0.1, 0.5], [0, r + 0.98, -2.0], 0.02);
    ({ turret, gun } = roofGun());
    turretAt = [0, r + 1.74, -0.4];
    half = [W / 2, 1.0, L / 2];
  } else if (type === "army-truck") {
    const W = 2.5,
      L = 8;
    r = 0.58;
    wheels = [-1, 1].flatMap((s) => [2.7, -1.3, -2.75].map((z) => [s * (W / 2 - 0.3), r, z] as Point));
    body.box("frame", [1.1, 0.35, L - 0.4], [0, r + 0.1, 0], 0.03);
    // Cab with a flat windshield.
    body.box("paint", [W, 1.5, 2.3], [0, r + 1.1, L / 2 - 1.3], 0.08);
    body.box("paint", [W, 0.6, 1.0], [0, r + 0.55, L / 2 - 0.3], 0.06);
    body.box("glass", [W - 0.4, 0.6, 0.05], [0, r + 1.5, L / 2 - 0.14], 0.02);
    for (const s of [-1, 1]) {
      body.box("glass", [0.05, 0.5, 0.9], [s * (W / 2 + 0.01), r + 1.5, L / 2 - 1.1], 0.02);
      body.box("lamp", [0.22, 0.16, 0.06], [s * 0.9, r + 0.75, L / 2 + 0.2], 0.03);
      body.box("red", [0.16, 0.1, 0.05], [s * 1.0, r + 0.6, -L / 2 - 0.01], 0.02);
      body.box("paint", [0.35, 0.08, 1.2], [s * (W / 2 - 0.1), r + 0.66, 2.7], 0.03);
      body.box("dark", [0.3, 0.45, 0.6], [s * (W / 2 - 0.15), r + 0.3, 1.2], 0.03); // fuel tank / steps
    }
    // The cargo bed and the canvas cover over its bows.
    body.box("frame", [W, 0.25, 5.2], [0, r + 0.55, -1.25], 0.03);
    body.box("paint", [W + 0.04, 1.9, 5.1], [0, r + 1.65, -1.25], 0.35);
    for (let i = 0; i < 5; i++) body.box("dark", [W + 0.08, 0.05, 0.06], [0, r + 2.6, -3.5 + i * 1.12], 0.02);
    ({ turret, gun } = roofGun());
    turretAt = [0.45, r + 1.9, L / 2 - 1.6];
    half = [W / 2, 1.6, L / 2];
  } else if (type === "army-mrap") {
    const W = 2.6,
      L = 6.5;
    r = 0.62;
    wheels = [-1, 1].flatMap((s) => [2.1, -2.0].map((z) => [s * (W / 2 - 0.3), r, z] as Point));
    // The V-shaped belly that deflects a blast, then a tall armored box.
    for (const s of [-1, 1])
      body.box("paint", [1.4, 0.12, L * 0.8], [s * 0.55, r + 0.35, 0], 0.03, [0, 0, s * 0.45]);
    body.box("paint", [W, 1.9, L * 0.78], [0, r + 1.5, -0.4], 0.1);
    body.box("paint", [W - 0.1, 1.0, 1.4], [0, r + 0.95, L / 2 - 0.6], 0.08);
    body.box("glass", [W - 0.3, 0.75, 0.06], [0, r + 1.95, L * 0.39 - 0.4 + 0.02], 0.03, [-0.15, 0, 0]);
    for (const s of [-1, 1]) {
      for (const z of [0.9, -0.3, -1.5]) body.box("glass", [0.06, 0.55, 0.6], [s * (W / 2 + 0.01), r + 2.0, z], 0.03);
      body.box("lamp", [0.24, 0.16, 0.06], [s * 0.9, r + 1.2, L / 2 + 0.11], 0.03);
      body.box("red", [0.16, 0.1, 0.05], [s * 1.0, r + 1.0, -L / 2 + 0.05], 0.02);
      body.box("dark", [0.35, 0.8, 0.25], [s * (W / 2 + 0.05), r + 1.2, -L / 2 + 0.6], 0.03);
    }
    ({ turret, gun } = roofGun());
    turretAt = [0, r + 2.45, -0.6];
    half = [W / 2, 1.6, L / 2];
  } else if (type === "army-apc") {
    const W = 2.9,
      L = 7.4;
    r = 0.6;
    wheels = [-1, 1].flatMap((s) => [2.6, 1.2, -0.6, -2.1].map((z) => [s * (W / 2 - 0.3), r, z] as Point));
    body.box("paint", [W - 0.4, 0.8, L * 0.92], [0, r + 0.55, 0], 0.08);
    body.box("paint", [W, 0.9, L * 0.84], [0, r + 1.2, -0.25], 0.1);
    body.box("paint", [W - 0.3, 0.12, 1.8], [0, r + 1.1, L * 0.4], 0.04, [0.45, 0, 0]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        body.box("glass", [0.05, 0.12, 0.3], [s * (W / 2 + 0.01), r + 1.4, -1.6 + i * 1.1], 0.02);
      body.box("lamp", [0.22, 0.14, 0.06], [s * 0.9, r + 0.95, L / 2 - 0.1], 0.03);
      body.box("dark", [0.06, 0.6, 0.9], [s * (W / 2 + 0.02), r + 1.15, -L / 2 + 1.2], 0.02);
    }
    const t = new Bucket();
    t.box("paint", [1.3, 0.5, 1.5], [0, 0.25, 0], 0.08);
    t.box("glass", [0.4, 0.12, 0.04], [0.3, 0.42, 0.76], 0.02);
    turret = t.build();
    const g = new Bucket();
    g.box("dark", [0.3, 0.25, 0.4], [0, 0, 0.1], 0.03);
    g.tube("dark", [0, 0, 0.3], [0, 0, 1.6], 0.045);
    gun = g.build();
    turretAt = [0, r + 1.65, 0.3];
    gunAt = [0, 0.28, 0.75];
    muzzle = 1.6;
    half = [W / 2, 1.3, L / 2];
  } else {
    // Missile launcher truck: cab up front, a rocket pod on a turntable.
    const W = 2.7,
      L = 9;
    r = 0.6;
    wheels = [-1, 1].flatMap((s) => [3.0, -1.3, -2.8].map((z) => [s * (W / 2 - 0.3), r, z] as Point));
    body.box("frame", [1.2, 0.4, L - 0.4], [0, r + 0.1, 0], 0.03);
    body.box("paint", [W, 1.6, 2.2], [0, r + 1.2, L / 2 - 1.1], 0.1);
    body.box("glass", [W - 0.4, 0.65, 0.05], [0, r + 1.6, L / 2 + 0.01], 0.02, [-0.12, 0, 0]);
    body.box("frame", [W, 0.3, 6.2], [0, r + 0.55, -1.3], 0.03);
    for (const s of [-1, 1]) {
      body.box("lamp", [0.22, 0.16, 0.06], [s * 0.95, r + 0.7, L / 2 + 0.01], 0.03);
      body.box("frame", [0.2, 0.6, 0.2], [s * (W / 2 - 0.1), r + 0.1, -L / 2 + 0.4], 0.02); // outriggers
      body.box("glass", [0.05, 0.5, 0.9], [s * (W / 2 + 0.01), r + 1.6, L / 2 - 1.0], 0.02);
    }
    const t = new Bucket();
    t.add("dark", new THREE.CylinderGeometry(0.8, 0.9, 0.3, 16).translate(0, 0.15, 0));
    t.box("frame", [0.4, 0.8, 0.5], [0, 0.6, -0.6], 0.03);
    turret = t.build();
    const g = new Bucket();
    g.box("paint", [2.1, 1.1, 4.4], [0, 0.4, 1.6], 0.06);
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * 0.9 - 0.45,
        y = Math.floor(i / 2) * 0.5 + 0.15;
      g.add("dark", new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14).rotateX(Math.PI / 2).translate(x, y, 3.83));
      g.add("red", new THREE.ConeGeometry(0.14, 0.3, 10).rotateX(Math.PI / 2).translate(x, y, 3.82));
    }
    gun = g.build();
    turretAt = [0, r + 0.75, -2.2];
    gunAt = [0, 0.8, -0.6];
    muzzle = 4;
    gunRest = 0.35;
    half = [W / 2, 1.6, L / 2];
  }
  return {
    body: body.build(),
    turret,
    turretAt,
    gun,
    gunAt,
    muzzle,
    gunRest,
    wheels: { parts: wheelSet(r, tw), at: wheels, radius: r },
    rotors: [],
    half,
  };
}

// ---------------------------------------------------------------------------
// Turrets you set up
// ---------------------------------------------------------------------------

function aaTurret(): ArmyModelParts {
  const body = new Bucket();
  body.add("dark", new THREE.CylinderGeometry(1.5, 1.7, 0.5, 20).translate(0, 0.25, 0));
  body.add("frame", new THREE.CylinderGeometry(0.6, 0.8, 0.6, 14).translate(0, 0.8, 0));
  const turret = new Bucket();
  turret.box("paint", [2.2, 0.5, 1.8], [0, 0.25, 0], 0.08);
  turret.box("frame", [0.6, 0.6, 0.6], [0, 0.75, -0.4], 0.05); // seat
  turret.box("dark", [0.5, 0.08, 0.5], [0, 1.05, -0.4], 0.02);
  for (const s of [-1, 1]) turret.box("paint", [0.25, 1.1, 0.9], [s * 0.95, 0.85, 0.1], 0.05);
  const gun = new Bucket();
  for (const s of [-1, 1]) {
    gun.box("paint", [0.45, 0.5, 1.1], [s * 0.85, 0, 0.2], 0.05); // ammo box / receiver
    for (const o of [-0.1, 0.1]) gun.tube("dark", [s * 0.85 + o, 0.08, 0.6], [s * 0.85 + o, 0.08, 2.4], 0.05, 0.04);
  }
  gun.box("glass", [0.3, 0.3, 0.05], [0, 0.35, 0.3], 0.02);
  return {
    body: body.build(),
    turret: turret.build(),
    turretAt: [0, 1.1, 0],
    gun: gun.build(),
    gunAt: [0, 0.9, 0.2],
    muzzle: 2.4,
    gunRest: 0.5,
    wheels: null,
    rotors: [],
    half: [1.6, 1.4, 1.6],
  };
}

function mortar(): ArmyModelParts {
  const body = new Bucket();
  body.add("dark", new THREE.CylinderGeometry(0.42, 0.45, 0.06, 16).translate(0, 0.03, 0));
  const turret = new Bucket();
  for (const s of [-1, 1]) turret.tube("frame", [s * 0.35, 0, 0.55], [0, 0.6, 0.35], 0.022);
  const gun = new Bucket();
  gun.tube("paint", [0, 0, 0], [0, 0, 1.25], 0.07, 0.065);
  gun.tube("dark", [0, 0, 1.2], [0, 0, 1.3], 0.08);
  return {
    body: body.build(),
    turret: turret.build(),
    turretAt: [0, 0.08, 0],
    gun: gun.build(),
    gunAt: [0, 0.04, -0.1],
    muzzle: 1.3,
    gunRest: 0.95,
    wheels: null,
    rotors: [],
    half: [0.6, 0.6, 0.8],
  };
}

// ---------------------------------------------------------------------------
// Aircraft
// ---------------------------------------------------------------------------

function rotor(blades: number, radius: number, chord: number): Parts {
  const k = new Bucket();
  k.add("dark", new THREE.CylinderGeometry(0.22, 0.22, 0.35, 12));
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    k.add(
      "dark",
      new THREE.BoxGeometry(radius, 0.05, chord)
        .translate(radius / 2, 0.1, 0)
        .rotateY(a),
    );
  }
  return k.build();
}

function transportHeli(): ArmyModelParts {
  const body = new Bucket();
  body.box("paint", [3.0, 3.0, 12.5], [0, 2.4, 0], 0.7);
  body.ball("paint", [1.5, 1.5, 1.6], [0, 2.3, 6.0]);
  body.ball("glass", [1.2, 0.7, 1.0], [0, 2.9, 6.5]);
  // The tall rear pylon and the front rotor tower.
  body.box("paint", [1.6, 2.6, 3.0], [0, 4.2, -5.2], 0.4);
  body.box("paint", [1.4, 0.9, 1.8], [0, 4.1, 5.2], 0.3);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) body.box("glass", [0.04, 0.5, 0.5], [s * 1.51, 2.9, 3 - i * 1.6], 0.03);
    body.ball("paint", [0.5, 0.5, 2.2], [s * 1.6, 1.2, 0.5]); // side fuel pods
    body.wheel("rubber", 0.45, 0.35, [s * 1.4, 0.45, 3.5]);
    body.wheel("rubber", 0.45, 0.35, [s * 1.4, 0.45, -3.8]);
    body.box("dark", [0.8, 0.8, 1.6], [s * 1.0, 4.8, -5.6], 0.2); // engines
  }
  body.box("frame", [2.6, 0.08, 1.5], [0, 1.0, -6.3], 0.02, [-0.25, 0, 0]); // ramp
  return {
    body: body.build(),
    turret: null,
    turretAt: [0, 0, 0],
    gun: null,
    gunAt: [1.5, 2.5, 4.5],
    muzzle: 1.0,
    gunRest: 0,
    wheels: null,
    rotors: [
      { parts: rotor(3, 8.6, 0.65), at: [0, 4.75, 5.4], axis: "y", radius: 8.6 },
      { parts: rotor(3, 8.6, 0.65), at: [0, 5.65, -5.6], axis: "y", radius: 8.6 },
    ],
    half: [1.9, 2.6, 7.5],
  };
}

function drone(): ArmyModelParts {
  const body = new Bucket();
  body.box("paint", [0.8, 0.32, 1.3], [0, 0.55, 0], 0.1);
  body.ball("dark", [0.2, 0.2, 0.2], [0, 0.4, 0.55]);
  body.ball("glass", [0.12, 0.12, 0.12], [0, 0.38, 0.65]);
  body.add("red", new THREE.CylinderGeometry(0.08, 0.08, 0.9, 10).rotateX(Math.PI / 2).translate(0, 0.32, 0));
  const arms: Point[] = [
    [1.25, 0.62, 1.25],
    [-1.25, 0.62, 1.25],
    [1.25, 0.62, -1.25],
    [-1.25, 0.62, -1.25],
  ];
  for (const a of arms) {
    body.tube("frame", [0, 0.6, 0], a, 0.05);
    body.add("dark", new THREE.CylinderGeometry(0.12, 0.12, 0.2, 10).translate(a[0], a[1], a[2]));
    body.tube("frame", [a[0], a[1], a[2]], [a[0], 0, a[2]], 0.025);
  }
  return {
    body: body.build(),
    turret: null,
    turretAt: [0, 0, 0],
    gun: null,
    gunAt: [0, 0.3, 0.6],
    muzzle: 0.3,
    gunRest: 0,
    wheels: null,
    rotors: arms.map((a) => ({ parts: rotor(2, 0.7, 0.1), at: [a[0], a[1] + 0.12, a[2]] as Point, axis: "y" as const, radius: 0.7 })),
    half: [1.6, 0.5, 1.6],
  };
}

const cache = new Map<string, ArmyModelParts>();
/** The model for one military type, built on first use. */
export function armyModelParts(type: string): ArmyModelParts {
  let m = cache.get(type);
  if (m) return m;
  switch (type) {
    case "army-tank":
    case "army-lighttank":
      m = tank(type);
      break;
    case "army-ifv":
      m = ifv();
      break;
    case "army-artillery":
      m = artillery();
      break;
    case "army-aaturret":
      m = aaTurret();
      break;
    case "army-mortar":
      m = mortar();
      break;
    case "army-attackheli":
      m = attackHeli();
      break;
    case "army-transportheli":
      m = transportHeli();
      break;
    case "army-drone":
      m = drone();
      break;
    case "army-fighterjet":
      m = fighterJet();
      break;
    case "army-attackjet":
      m = attackJet();
      break;
    case "army-patrolboat":
      m = patrolBoat();
      break;
    default:
      m = wheeled(type);
  }
  cache.set(type, m);
  return m;
}
