/**
 * Hank's Stunt Park dressing: everything that makes it look like a real stunt
 * park and not dirt with wedges on it. Steel framing on the ramps, coping on
 * the half-pipe and bowls, the loop's truss and legs, the Mega Ramp tower's
 * scaffold and stairs, real school buses, the Long Launch's frame, chevrons
 * and edge lights, tyre walls on the dirt track's berms, a grandstand, an
 * announcer booth, light towers, a pit area, hay bales and flags.
 *
 * Visual only, apart from new solid props (stands, booth, towers, stairs,
 * tents, trailers, tyre walls, hay bales), which get box colliders here. The
 * ramps' own colliders (lib/stuntParkGeometry.ts) are untouched. Everything is
 * added to one Kit and merged per material, built once.
 */
import * as THREE from "three";
import type { Kit, V3 } from "./architecture/kit";
import {
  BLEACHERS,
  BOOTH,
  BOWLS,
  BERM_TIRE_RADIUS,
  CLIMB_WALL,
  corridorDir,
  corridorPoint,
  DIRT_TRACK,
  HALF_PIPE,
  KICKER_SIZES,
  KICKERS,
  LAUNCH,
  LAUNCH_RAMP,
  LAUNCH_RAMP_D,
  LIGHT_TOWERS,
  LONG_JUMP,
  LOOP,
  MEGA,
  MEGA_BUS,
  MEGA_STAIRS,
  PARK_GROUND,
  PIT,
  SPINE,
  WALL_RIDE,
  WALL_RIDE_DECK,
  WALL_RIDE_R,
  WALL_RIDE_RUN,
  WALL_RIDE_START_Z,
} from "../lib/stuntPark";
import { kickerAngle, LOOP_THICK, loopCenter, MEGA_ACCESS, MEGA_ROLL_IN_START, MEGA_TOWER_TOP, placePoint, type Place } from "../lib/stuntParkGeometry";

const G = PARK_GROUND;
const E = Math.PI / 2;

export const DRESS = {
  steel: "steel|#8f98a3",
  galv: "steel|#b9c0c7",
  darkSteel: "paint|#3b4048|0.5|0.6",
  yellow: "paint|#ffd21f|0.45",
  black: "paint|#141414|0.7",
  tire: "paint|#1b1b1d|0.95",
  hub: "steel|#c3c8cd",
  plank: "lumber|#c9a06b",
  glass: "paint|#1c2a33|0.15|0.3",
  white: "paint|#f2f0ea|0.6",
  red: "paint|#d63a2f|0.45",
  blue: "paint|#2f6fd6|0.45",
  hay: "straw|#d8b45a",
  busYellow: "paint|#f2a900|0.4",
  lampWhite: "glow|#fff4cf|0.9",
  lampRed: "glow|#ff2a1a|0.9",
  lampAmber: "glow|#ffaa00|0.9",
} as const;

/** A circle-arc kicker's surface height `a` meters along it (lib/stuntParkGeometry kickerCurve). */
function arcHeight(length: number, height: number, a: number): number {
  const r = length / Math.sin(kickerAngle(length, height));
  const x = Math.min(a, length);
  return r - Math.sqrt(Math.max(0, r * r - x * x));
}

const P = (pl: Place, a: number, u: number, s: number): V3 => placePoint(pl, a, u, s);

/** Studs, a sill and a top chord down one side of a ramp, following its surface. */
function sideFrame(k: Kit, pl: Place, half: number, a0: number, a1: number, h: (a: number) => number, step = 1.2) {
  for (const side of [-1, 1]) {
    const s = side * (half + 0.05);
    const n = Math.max(1, Math.round((a1 - a0) / step));
    k.beam(DRESS.steel, P(pl, a0, 0.06, s), P(pl, a1, 0.06, s), 0.1);
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const top = h(a);
      if (top > 0.15) k.beam(DRESS.steel, P(pl, a, 0, s), P(pl, a, top - 0.02, s), 0.09);
      if (i < n) {
        const b = a0 + ((a1 - a0) * (i + 1)) / n;
        k.beam(DRESS.steel, P(pl, a, h(a) + 0.03, s), P(pl, b, h(b) + 0.03, s), 0.09);
        // Cross bracing in every other bay.
        if (i % 2 === 0 && h(b) > 0.6) k.beam(DRESS.galv, P(pl, a, 0.1, s), P(pl, b, h(b) * 0.9, s), 0.06);
      }
    }
  }
}

/** A plywood kicker's steel frame: side framing, the open back's posts and braces, a yellow lip. */
function dressKicker(k: Kit, pl: Place, L: number, H: number, half: number) {
  sideFrame(k, pl, half, 0, L, (a) => arcHeight(L, H, a), Math.max(0.9, L / 6));
  for (const s of [-half + 0.1, 0, half - 0.1]) k.beam(DRESS.steel, P(pl, L + 0.06, 0, s), P(pl, L + 0.06, H, s), 0.12);
  k.beam(DRESS.galv, P(pl, L + 0.08, 0.1, -half + 0.15), P(pl, L + 0.08, H - 0.1, half - 0.15), 0.07);
  k.beam(DRESS.galv, P(pl, L + 0.08, 0.1, half - 0.15), P(pl, L + 0.08, H - 0.1, -half + 0.15), 0.07);
  // The lip: a yellow hazard edge with a black line under it.
  k.beam(DRESS.yellow, P(pl, L - 0.1, H + 0.025, -half), P(pl, L - 0.1, H + 0.025, half), 0.16, 0.05);
  k.beam(DRESS.black, P(pl, L - 0.32, arcHeight(L, H, L - 0.32) + 0.02, -half), P(pl, L - 0.32, arcHeight(L, H, L - 0.32) + 0.02, half), 0.1, 0.04);
}

/* ------------------------------ buses ------------------------------------ */

export type LabelSpot = { x: number; y: number; z: number; yaw: number };

/** One school bus in its own frame: length along z (front at +z), on the ground. */
function schoolBus(k: Kit, labels: LabelSpot[], at: { x: number; z: number }) {
  const { length: L, width: W } = MEGA_BUS;
  const front = L / 2;
  const bodyFront = front - 2.0;
  // Body, rounded roof, skirt and bumpers.
  k.box(DRESS.busYellow, [W, 2.3, L - 2.0], [0, 2.0, -1.0]);
  k.at([0, 3.15, 0], 0, () =>
    k.prism(
      DRESS.busYellow,
      Array.from({ length: 13 }, (_, i) => {
        const t = (i / 12) * Math.PI;
        return [Math.cos(t) * (W / 2), Math.sin(t) * 0.34] as [number, number];
      }),
      L - 2.0,
      -front,
    ),
  );
  k.box(DRESS.black, [W - 0.1, 0.45, L - 0.8], [0, 0.72, -0.3]);
  k.box(DRESS.black, [W + 0.06, 0.28, 0.22], [0, 0.72, front - 0.11]);
  k.box(DRESS.black, [W + 0.06, 0.3, 0.2], [0, 0.85, -front + 0.1]);
  // The front hood and grille.
  k.box(DRESS.busYellow, [W * 0.9, 1.15, 1.9], [0, 1.45, front - 0.95 - 0.12]);
  // On the hood's front face (it ends 0.12 m short of the bumper line).
  const face = front - 0.12 + 0.03;
  k.box(DRESS.black, [1.3, 0.75, 0.05], [0, 1.4, face]);
  for (let i = 0; i < 4; i++) k.box(DRESS.hub, [1.2, 0.04, 0.05], [0, 1.15 + i * 0.17, face + 0.03]);
  for (const sx of [-0.88, 0.88]) k.box("paint|#fff6d8|0.2", [0.3, 0.22, 0.05], [sx, 1.62, face]);
  // Windshield and the window row with yellow frames, both sides.
  k.box(DRESS.glass, [W * 0.88, 1.0, 0.05], [0, 2.55, bodyFront + 0.03]);
  k.box(DRESS.glass, [W * 0.8, 0.9, 0.05], [0, 2.55, -front + 0.97]);
  for (const side of [-1, 1]) {
    const x = side * (W / 2 + 0.01);
    k.box(DRESS.glass, [0.03, 0.85, L - 3.0], [x, 2.6, -1.0]);
    for (let z = -front + 1.1; z <= bodyFront - 0.2; z += 0.95) k.box(DRESS.busYellow, [0.05, 0.9, 0.1], [x + side * 0.01, 2.6, z]);
    // Three black rub rails.
    for (const y of [1.05, 1.5, 2.08]) k.box(DRESS.black, [0.05, 0.08, L - 2.2], [x + side * 0.02, y, -1.0]);
    labels.push({
      x: at.x + x + side * 0.05,
      y: G + 1.28,
      z: at.z - 1.0,
      yaw: side * E,
    });
    // Wheels: front and rear, with hubs.
    for (const z of [front - 1.55, -front + 2.6]) {
      const tire = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 16);
      tire.rotateZ(Math.PI / 2);
      k.raw(DRESS.tire, tire, [side * (W / 2 - 0.2), 0.52, z]);
      const hub = new THREE.CylinderGeometry(0.26, 0.26, 0.36, 10);
      hub.rotateZ(Math.PI / 2);
      k.raw(DRESS.hub, hub, [side * (W / 2 - 0.19), 0.52, z]);
    }
  }
  // The stop-sign arm folded on the driver's side.
  const stop = new THREE.CylinderGeometry(0.3, 0.3, 0.03, 8);
  stop.rotateZ(Math.PI / 2);
  stop.rotateX(Math.PI / 8);
  k.raw(DRESS.white, stop, [-W / 2 - 0.05, 2.0, bodyFront - 1.2]);
  const stopRed = new THREE.CylinderGeometry(0.26, 0.26, 0.035, 8);
  stopRed.rotateZ(Math.PI / 2);
  stopRed.rotateX(Math.PI / 8);
  k.raw(DRESS.red, stopRed, [-W / 2 - 0.07, 2.0, bodyFront - 1.2]);
  k.box(DRESS.black, [0.05, 0.06, 0.5], [-W / 2 - 0.04, 2.0, bodyFront - 0.8]);
  // Red and amber warning lights, front and back.
  for (const z of [bodyFront + 0.03, -front - 0.03])
    for (const sx of [-1, 1]) {
      k.box(DRESS.lampRed, [0.22, 0.16, 0.06], [sx * 0.98, 3.25, z]);
      k.box(DRESS.lampAmber, [0.2, 0.14, 0.06], [sx * 0.66, 3.25, z]);
    }
}

/** A box truck (cab forward at +z). */
function boxTruck(k: Kit) {
  const { length: L, width: W, height: H } = MEGA_BUS;
  k.box(DRESS.white, [W, H, L * 0.68], [0, H / 2 + 0.35, -L * 0.14]);
  k.box(DRESS.red, [W + 0.02, 0.5, L * 0.68], [0, 1.4, -L * 0.14]);
  k.box(DRESS.red, [W, H * 0.78, L * 0.26], [0, H * 0.39 + 0.35, L * 0.36]);
  k.box(DRESS.glass, [W * 0.9, 0.75, 0.05], [0, H * 0.62 + 0.35, L * 0.49]);
  for (const side of [-1, 1]) {
    k.box(DRESS.glass, [0.04, 0.6, 1.0], [side * (W / 2 + 0.01), H * 0.62 + 0.35, L * 0.38]);
    for (const z of [L * 0.36, -L * 0.3, -L * 0.42]) {
      const tire = new THREE.CylinderGeometry(0.5, 0.5, 0.34, 16);
      tire.rotateZ(Math.PI / 2);
      k.raw(DRESS.tire, tire, [side * (W / 2 - 0.2), 0.5, z]);
    }
  }
  k.box(DRESS.black, [W + 0.06, 0.28, 0.22], [0, 0.6, L / 2 - 0.1]);
}

/* ---------------------------- the dressing --------------------------------- */

/** Where the crowd stands: one spot per spectator, facing the field (south). */
export function crowdSpots(): LabelSpot[] {
  const b = BLEACHERS;
  const out: LabelSpot[] = [];
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < b.rows; r++)
    for (let x = -b.length / 2 + 0.8; x <= b.length / 2 - 0.8; x += 1.05) {
      if (rand() < 0.28) continue;
      out.push({ x: b.x + x + (rand() - 0.5) * 0.3, y: G + rowSeat(r) + 0.04, z: rowZ(r) + 0.05, yaw: Math.PI + (rand() - 0.5) * 0.5 });
    }
  return out;
}
const rowSeat = (r: number) => 0.45 + r * 0.55;
const rowZ = (r: number) => BLEACHERS.z - BLEACHERS.depth / 2 + 0.7 + (r * (BLEACHERS.depth - 1.4)) / (BLEACHERS.rows - 1);

/** Everything else, into the park's Kit. Returns the bus label spots. */
export function dressPark(k: Kit): { busLabels: LabelSpot[] } {
  const busLabels: LabelSpot[] = [];

  // ---- The Mega Ramp's bus gap: school buses and box trucks. ----
  MEGA.busXs.forEach((bx, i) =>
    k.at([bx, G, MEGA.z], 0, () => {
      if (i === 1 || i === 4) boxTruck(k);
      else schoolBus(k, busLabels, { x: bx, z: MEGA.z });
      k.solid([MEGA_BUS.width, MEGA_BUS.height + 0.35, MEGA_BUS.length], [0, (MEGA_BUS.height + 0.35) / 2, 0]);
    }),
  );

  // ---- The Mega Ramp: kicker and landing framing, the tower scaffold, stairs, start posts. ----
  const megaKick: Place = { x: MEGA.kickerStartX, y: G, z: MEGA.z, yaw: E };
  dressKicker(k, megaKick, MEGA.kickerLipX - MEGA.kickerStartX, MEGA.kickerLip, MEGA.halfWidth);
  {
    const landLen = MEGA.landingEndX - MEGA.landingTopX;
    const pl: Place = { x: MEGA.landingTopX, y: G, z: MEGA.z, yaw: E };
    const ease = (t: number) => t * t * (3 - 2 * t);
    sideFrame(k, pl, MEGA.halfWidth, -1.5, landLen, (a) => (a <= 0 ? MEGA.landingTop : MEGA.landingTop * (1 - ease(a / landLen))), 2);
    const rollLen = MEGA.rollInEndX - MEGA_ROLL_IN_START;
    const rl: Place = { x: MEGA_ROLL_IN_START, y: G, z: MEGA.z, yaw: E };
    sideFrame(k, rl, MEGA.halfWidth, 0, rollLen, (a) => MEGA_TOWER_TOP * (1 - ease(a / rollLen)), 1.6);
  }
  {
    // The tower: scaffold poles, ledgers and braces round the platform block.
    const x0 = MEGA_ACCESS.x - MEGA_ACCESS.width / 2,
      x1 = MEGA_ACCESS.x + MEGA_ACCESS.width / 2,
      z0 = MEGA_ACCESS.zEnd,
      z1 = MEGA_ACCESS.zTop;
    const T = MEGA_TOWER_TOP;
    const faces: [V3, V3][] = [
      [[x0 - 0.12, 0, z0], [x0 - 0.12, 0, z1]],
      [[x0, 0, z0 - 0.12], [x1, 0, z0 - 0.12]],
    ];
    for (const [a, b] of faces) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const n = Math.round(len / 2.2);
      for (let i = 0; i <= n; i++) {
        const x = a[0] + ((b[0] - a[0]) * i) / n,
          z = a[2] + ((b[2] - a[2]) * i) / n;
        k.pipe(DRESS.galv, [x, G, z], [x, G + T + 1.1, z], 0.07);
        if (i < n) {
          const nx = a[0] + ((b[0] - a[0]) * (i + 1)) / n,
            nz = a[2] + ((b[2] - a[2]) * (i + 1)) / n;
          for (let y = 2; y < T; y += 2) k.pipe(DRESS.galv, [x, G + y, z], [nx, G + y, nz], 0.05);
          k.pipe(DRESS.galv, [x, G + (i % 2 ? 0.2 : T - 0.2), z], [nx, G + (i % 2 ? T - 0.2 : 0.2), nz], 0.045);
          // The platform railing (west and south edges).
          k.pipe(DRESS.yellow, [x, G + T + 1.05, z], [nx, G + T + 1.05, nz], 0.05);
          k.pipe(DRESS.yellow, [x, G + T + 0.55, z], [nx, G + T + 0.55, nz], 0.04);
        }
      }
    }
    // The start posts and crossbar over the drop-in (the SEND IT! banner hangs here).
    for (const side of [-1, 1]) {
      const z = MEGA.z + side * (MEGA.halfWidth + 0.35);
      k.box(DRESS.red, [0.35, 5, 0.35], [x1 - 0.4, G + T + 2.5, z]);
      k.solid([0.35, 5, 0.35], [x1 - 0.4, G + T + 2.5, z]);
    }
    k.box(DRESS.red, [0.35, 0.35, MEGA.halfWidth * 2 + 1.05], [x1 - 0.4, G + T + 5, MEGA.z]);
    // Stairs down the south side.
    const st = MEGA_STAIRS;
    const steps = 24;
    const run = (st.zFrom - st.zTo) / steps;
    k.box(DRESS.darkSteel, [st.width, 0.2, 1.6], [st.x, G + T - 0.1, st.zFrom + 0.3]);
    k.solid([st.width, 0.2, 1.6], [st.x, G + T - 0.1, st.zFrom + 0.3]);
    for (let i = 0; i < steps; i++) {
      const y = T * (1 - (i + 1) / steps),
        z = st.zFrom - run * (i + 0.5);
      k.box(DRESS.darkSteel, [st.width, 0.08, run + 0.05], [st.x, G + y + 0.36, z]);
      k.solid([st.width, y + 0.4, run], [st.x, G + (y + 0.4) / 2, z]);
    }
    for (const side of [-1, 1]) {
      const x = st.x + side * (st.width / 2 + 0.05);
      k.beam(DRESS.steel, [x, G + T, st.zFrom], [x, G, st.zTo], 0.14, 0.3);
      k.pipe(DRESS.yellow, [x, G + T + 1, st.zFrom], [x, G + 1, st.zTo], 0.04);
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const z = st.zFrom + (st.zTo - st.zFrom) * t,
          y = T * (1 - t);
        k.pipe(DRESS.yellow, [x, G + y, z], [x, G + y + 1, z], 0.035);
      }
    }
  }

  // ---- Kickers everywhere: plywood decks on steel frames. ----
  for (const kk of KICKERS) {
    const s = KICKER_SIZES[kk.size];
    dressKicker(k, { x: kk.x, y: G, z: kk.z, yaw: kk.yaw }, s.length, s.height, s.half);
  }
  {
    const s = KICKER_SIZES[LONG_JUMP.kicker];
    dressKicker(k, { x: LONG_JUMP.x, y: G, z: LONG_JUMP.z, yaw: -E }, s.length, s.height, s.half);
  }
  {
    const half = SPINE.length / 2;
    const pl: Place = { x: SPINE.x, y: G, z: SPINE.z + half, yaw: Math.PI };
    sideFrame(k, pl, SPINE.half, 0, SPINE.length, (a) => arcHeight(half, SPINE.height, a <= half ? a : SPINE.length - a), 1.2);
    k.beam(DRESS.yellow, P(pl, half, SPINE.height + 0.03, -SPINE.half), P(pl, half, SPINE.height + 0.03, SPINE.half), 0.14, 0.05);
  }

  // ---- The half-pipe and bowls: steel coping on every lip. ----
  {
    const hp = HALF_PIPE;
    for (const side of [-1, 1]) {
      const x = hp.x + side * (hp.flat / 2 + hp.radius);
      k.pipe(DRESS.galv, [x, G + hp.radius + 0.6 + 0.02, hp.z - hp.length / 2], [x, G + hp.radius + 0.6 + 0.02, hp.z + hp.length / 2], 0.07, 10);
      // A railing across the far (south) end of each deck; the north end,
      // with its ramp up, stays open to drop in from.
      const xa = hp.x + side * (hp.flat / 2 + hp.radius + 0.15),
        xb = hp.x + side * (hp.flat / 2 + hp.radius + hp.deck - 0.1);
      const y = G + hp.radius + 0.6,
        z = hp.z - hp.length / 2 + 0.1;
      for (const x of [xa, (xa + xb) / 2, xb]) k.pipe(DRESS.yellow, [x, y, z], [x, y + 1, z], 0.035);
      k.pipe(DRESS.yellow, [xa, y + 1, z], [xb, y + 1, z], 0.04);
    }
    // A painted centre line on the flat bottom.
    k.box(DRESS.blue, [0.3, 0.03, hp.length - 1], [hp.x, G + 0.035, hp.z]);
  }
  for (const b of BOWLS) {
    const ring = new THREE.TorusGeometry(b.radius, 0.07, 8, 72);
    ring.rotateX(Math.PI / 2);
    k.raw(DRESS.galv, ring, [b.x, G + b.depth + 0.02, b.z]);
    const stripe = new THREE.RingGeometry(b.radius * 0.35 - 0.15, b.radius * 0.35 + 0.15, 48);
    stripe.rotateX(-Math.PI / 2);
    k.raw(DRESS.blue, stripe, [b.x, G + 0.07, b.z]);
  }

  // ---- The loop: a steel truss round the outside, and four legs. ----
  {
    const segs = 64;
    const half = LOOP.width / 2;
    const pt = (th: number, r: number, s: number): V3 => {
      const c = loopCenter(th);
      return [c.x + Math.sin(th) * r, c.y - Math.cos(th) * r, c.z + s];
    };
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2,
        b = ((i + 1) / segs) * Math.PI * 2;
      for (const s of [-half + 0.15, half - 0.15]) {
        k.pipe(DRESS.galv, pt(a, LOOP_THICK + 0.55, s), pt(b, LOOP_THICK + 0.55, s), 0.09, 8);
        if (i % 2 === 0) k.pipe(DRESS.steel, pt(a, LOOP_THICK, s), pt(a, LOOP_THICK + 0.55, s), 0.05, 6);
        if (i % 4 === 0) k.pipe(DRESS.steel, pt(a, LOOP_THICK, s), pt(b + 0.1, LOOP_THICK + 0.55, s), 0.04, 6);
      }
      if (i % 4 === 0) k.pipe(DRESS.steel, pt(a, LOOP_THICK + 0.55, -half + 0.15), pt(a, LOOP_THICK + 0.55, half - 0.15), 0.05, 6);
    }
    // Legs: at the loop's two sides (quarter and three-quarter turns), outside the lanes.
    for (const th of [Math.PI / 2, (Math.PI * 3) / 2]) {
      const c = loopCenter(th);
      const x = c.x + Math.sin(th) * (LOOP_THICK + 0.75);
      for (const s of [-half - 0.3, half + 0.3]) {
        const z = c.z + s;
        k.pipe(DRESS.galv, [x, G, z], [x, c.y, z], 0.16, 10);
        k.pipe(DRESS.steel, [x + Math.sin(th) * 2.2, G, z], [x, c.y * 0.55 + G * 0.45, z], 0.09, 8);
        k.box(DRESS.darkSteel, [0.8, 0.1, 0.8], [x, G + 0.05, z]);
        k.solid([0.4, c.y - G, 0.4], [x, (c.y + G) / 2, z]);
      }
      k.pipe(DRESS.steel, [x, c.y - 0.2, c.z - half - 0.3], [x, c.y - 0.2, c.z + half + 0.3], 0.08, 8);
    }
  }

  // ---- The wall-ride: framing on both curved ends, posts behind, coping along the top. ----
  {
    const w = WALL_RIDE;
    const back = WALL_RIDE_RUN + WALL_RIDE_DECK;
    const pl: Place = { x: w.x, y: G, z: WALL_RIDE_START_Z, yaw: Math.PI };
    const h = (a: number) => (a >= WALL_RIDE_RUN ? w.height : WALL_RIDE_R - Math.sqrt(Math.max(0, WALL_RIDE_R ** 2 - a * a)));
    sideFrame(k, pl, w.length / 2, 0, back, h, 0.9);
    for (let s = -w.length / 2 + 0.3; s <= w.length / 2 - 0.29; s += 2.4) k.beam(DRESS.steel, P(pl, back + 0.07, 0, s), P(pl, back + 0.07, w.height, s), 0.14);
    for (const y of [1.5, 3]) k.beam(DRESS.galv, P(pl, back + 0.09, y, -w.length / 2), P(pl, back + 0.09, y, w.length / 2), 0.08);
    k.pipe(DRESS.galv, P(pl, WALL_RIDE_RUN + 0.05, w.height + 0.06, -w.length / 2), P(pl, WALL_RIDE_RUN + 0.05, w.height + 0.06, w.length / 2), 0.08, 10);
  }

  // ---- The climb wall: steel frame and a railing round its top platform. ----
  {
    const c = CLIMB_WALL;
    const run = c.height / Math.tan(c.angle);
    const x0 = c.x - run - c.platform / 2 + run,
      x1 = x0 + c.platform;
    for (const side of [-1, 1]) {
      const z = c.z + side * (c.width / 2 - 0.1);
      k.pipe(DRESS.yellow, [x0, G + c.height + 1, z], [x1, G + c.height + 1, z], 0.05);
      for (const x of [x0, (x0 + x1) / 2, x1]) k.pipe(DRESS.yellow, [x, G + c.height, z], [x, G + c.height + 1, z], 0.04);
      for (let i = 0; i <= 4; i++) {
        const x = c.x - run - c.platform / 2 + (run * i) / 4;
        k.beam(DRESS.steel, [x, G, c.z + side * (c.width / 2 + 0.06)], [x, G + (c.height * i) / 4, c.z + side * (c.width / 2 + 0.06)], 0.1);
      }
    }
  }

  // ---- The Long Launch ramp: steel frame, chevrons up its face, edge lights. ----
  {
    const dir = corridorDir(LAUNCH);
    const at = corridorPoint(LAUNCH, LAUNCH_RAMP_D);
    const pl: Place = { x: at.x, y: G, z: at.z, yaw: Math.atan2(dir.x, dir.z) };
    const L = LAUNCH_RAMP.length,
      H = LAUNCH_RAMP.height,
      W = LAUNCH_RAMP.half;
    const R = L / Math.sin(LAUNCH_RAMP.angle);
    const u = (a: number) => R - Math.sqrt(Math.max(0, R * R - Math.min(a, L) ** 2));
    sideFrame(k, pl, W, 0, L + 1.5, (a) => u(a), 2.5);
    for (const s of [-W + 0.2, -W / 3, W / 3, W - 0.2]) k.beam(DRESS.steel, P(pl, L + 1.56, 0, s), P(pl, L + 1.56, H, s), 0.2);
    k.at([at.x, G, at.z], pl.yaw, () => {
      for (let a = 3; a < L - 1; a += 3.2) {
        const phi = Math.asin(Math.min(1, a / R));
        for (const side of [-1, 1])
          // Arms meet at the front: the chevron points up the ramp.
          k.box(DRESS.yellow, [0.32, 0.03, 1.7], [side * 0.62, u(a) + 0.035, a - 0.35], { rot: [-phi, -side * 0.62, 0] });
      }
      for (let a = 1; a <= L; a += 2) {
        const phi = Math.asin(Math.min(1, a / R));
        for (const side of [-1, 1]) k.box(a > L - 2 ? DRESS.lampRed : DRESS.lampAmber, [0.14, 0.1, 0.34], [side * (W - 0.18), u(a) + 0.07, a], { rot: [-phi, 0, 0] });
      }
      k.box(DRESS.yellow, [W * 2, 0.04, 0.25], [0, H + 0.03, L + 0.05]);
    });
  }

  // ---- The dirt track: tyre walls holding up both berms, hay bales round the infield. ----
  {
    const dt = DIRT_TRACK;
    for (const end of [1, -1]) {
      const cx = dt.x + end * dt.halfLength;
      const n = Math.round((Math.PI * BERM_TIRE_RADIUS) / 0.95);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI;
        const x = cx + end * Math.sin(a) * BERM_TIRE_RADIUS,
          z = dt.z - end * Math.cos(a) * BERM_TIRE_RADIUS;
        const bank = 0.06 + Math.sin(a) * 1.8;
        const stack = Math.max(1, Math.ceil((bank + 0.2) / 0.38));
        for (let j = 0; j < stack; j++) k.cylinder(DRESS.tire, 0.42, 0.42, 0.36, [x, G + 0.18 + j * 0.38, z], 14);
        k.solid([0.84, stack * 0.38, 0.84], [x, G + (stack * 0.38) / 2, z]);
      }
    }
    for (const z of [dt.z - dt.halfWidth + dt.width / 2 + 1.1, dt.z + dt.halfWidth - dt.width / 2 - 1.1])
      for (let x = dt.x - dt.halfLength + 3; x <= dt.x + dt.halfLength - 3; x += 4.2) {
        k.box(DRESS.hay, [1.2, 0.6, 0.7], [x, G + 0.3, z]);
        k.solid([1.2, 0.6, 0.7], [x, G + 0.3, z]);
      }
    // The start gantry over the start line (the AIR TIME banner hangs on it).
    const sx = dt.x - dt.halfLength + 1.5,
      sz = dt.z - dt.halfWidth;
    for (const side of [-1, 1]) {
      const z = sz + side * (dt.width / 2 + 0.6);
      k.box(DRESS.darkSteel, [0.3, 5, 0.3], [sx, G + 2.5, z]);
      k.solid([0.3, 5, 0.3], [sx, G + 2.5, z]);
    }
    k.box(DRESS.darkSteel, [0.3, 0.4, dt.width + 1.5], [sx, G + 5, sz]);
  }

  // ---- The grandstand, its hay-bale barrier, and the announcer booth. ----
  {
    const b = BLEACHERS;
    for (let r = 0; r < b.rows; r++) {
      const y = rowSeat(r),
        z = rowZ(r);
      k.box(DRESS.plank, [b.length, 0.08, 0.42], [b.x, G + y, z]);
      k.box(DRESS.plank, [b.length, 0.06, 0.4], [b.x, G + y - 0.38, z - 0.42]);
      // A solid step under each row (so you can walk up it too).
      k.solid([b.length, y, 0.9], [b.x, G + y / 2, z - 0.2]);
    }
    const top = rowSeat(b.rows - 1);
    for (let x = -b.length / 2; x <= b.length / 2 + 0.01; x += 3.75) {
      k.beam(DRESS.galv, [b.x + x, G, rowZ(0) - 0.3], [b.x + x, G + top, rowZ(b.rows - 1) + 0.2], 0.12);
      k.pipe(DRESS.galv, [b.x + x, G, rowZ(b.rows - 1) + 0.35], [b.x + x, G + top + 1.1, rowZ(b.rows - 1) + 0.35], 0.06);
    }
    k.pipe(DRESS.galv, [b.x - b.length / 2, G + top + 1.1, rowZ(b.rows - 1) + 0.35], [b.x + b.length / 2, G + top + 1.1, rowZ(b.rows - 1) + 0.35], 0.05);
    for (let x = b.x - b.length / 2 + 0.6; x <= b.x + b.length / 2 - 0.6; x += 1.3) {
      k.box(DRESS.hay, [1.2, 0.6, 0.7], [x, G + 0.3, b.z - b.depth / 2 - 1.6]);
    }
    k.solid([b.length - 0.6, 0.6, 0.7], [b.x, G + 0.3, b.z - b.depth / 2 - 1.6]);
    // Flags along the top.
    for (let x = -b.length / 2; x <= b.length / 2 + 0.01; x += 7.5) {
      const fx = b.x + x,
        fz = rowZ(b.rows - 1) + 0.4;
      k.pipe(DRESS.galv, [fx, G + top + 1.1, fz], [fx, G + top + 5, fz], 0.04);
      const flag = new THREE.BufferGeometry();
      flag.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.8, 0, 1.4, -0.4, 0, 0, 0, 0, 1.4, -0.4, 0, 0, -0.8, 0], 3));
      flag.computeVertexNormals();
      flag.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
      k.raw([DRESS.red, DRESS.blue, DRESS.yellow][Math.round(x / 7.5 + 2) % 3], flag, [fx, G + top + 5, fz]);
    }
  }
  {
    const bo = BOOTH;
    const h = bo.stilts;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(DRESS.steel, [0.2, h, 0.2], [bo.x + sx * (bo.size / 2 - 0.2), G + h / 2, bo.z + sz * (bo.size / 2 - 0.2)]);
    k.box(DRESS.white, [bo.size, 0.2, bo.size], [bo.x, G + h + 0.1, bo.z]);
    k.box(DRESS.blue, [bo.size, 1.0, bo.size], [bo.x, G + h + 0.7, bo.z]);
    k.box(DRESS.glass, [bo.size - 0.3, 1.2, 0.05], [bo.x, G + h + 1.8, bo.z - bo.size / 2 + 0.02]);
    for (const sx of [-1, 1]) k.box(DRESS.glass, [0.05, 1.2, bo.size - 0.6], [bo.x + sx * (bo.size / 2 - 0.02), G + h + 1.8, bo.z]);
    k.box(DRESS.white, [bo.size, 1.2, 0.1], [bo.x, G + h + 1.8, bo.z + bo.size / 2 - 0.05]);
    for (const [sx, sz] of [[-1, -1], [1, -1]]) k.box(DRESS.white, [0.15, 1.2, 0.15], [bo.x + sx * (bo.size / 2 - 0.08), G + h + 1.8, bo.z + sz * (bo.size / 2 - 0.08)]);
    k.box(DRESS.red, [bo.size + 0.6, 0.25, bo.size + 0.6], [bo.x, G + h + 2.55, bo.z]);
    // Two loudspeaker horns on the roof, aimed at the field.
    for (const sx of [-1, 1]) {
      const horn = new THREE.CylinderGeometry(0.32, 0.08, 0.7, 12, 1, true);
      horn.rotateX(-Math.PI / 2 - 0.25);
      k.raw(DRESS.white, horn, [bo.x + sx * 0.9, G + h + 3.1, bo.z - 0.4]);
    }
    k.solid([bo.size, h + 2.7, bo.size], [bo.x, G + (h + 2.7) / 2, bo.z]);
  }

  // ---- Light towers (with a ring of tyres round each foot). ----
  for (const t of LIGHT_TOWERS) {
    const h = 16;
    k.cylinder(DRESS.galv, 0.18, 0.28, h, [t.x, G + h / 2, t.z], 12);
    const yaw = Math.atan2(-480 - t.x + 0, -540 - t.z + 0) + 0;
    k.at([t.x, G + h, t.z], yaw, () => {
      k.box(DRESS.darkSteel, [3.2, 1.3, 0.25], [0, 0.4, 0.2]);
      for (const lx of [-1.05, 0, 1.05])
        for (const ly of [0.1, 0.7]) k.box(DRESS.lampWhite, [0.8, 0.45, 0.08], [lx, ly, 0.36]);
    });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.cylinder(DRESS.tire, 0.38, 0.38, 0.34, [t.x + Math.cos(a) * 0.75, G + 0.17, t.z + Math.sin(a) * 0.75], 12);
    }
    k.solid([1.9, 0.4, 1.9], [t.x, G + 0.2, t.z]);
    k.solid([0.6, h, 0.6], [t.x, G + h / 2, t.z]);
  }

  // ---- The pit area: three canopy tents, two trailers, tyre racks, tool chests. ----
  {
    const p = PIT;
    const tents: [number, number, string][] = [
      [p.x - 11, p.z + 9, DRESS.red],
      [p.x, p.z + 9, DRESS.blue],
      [p.x + 11, p.z + 9, DRESS.yellow],
    ];
    for (const [x, z, roof] of tents) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        k.pipe(DRESS.galv, [x + sx * 2.3, G, z + sz * 2.3], [x + sx * 2.3, G + 2.6, z + sz * 2.3], 0.05);
        k.solid([0.12, 2.6, 0.12], [x + sx * 2.3, G + 1.3, z + sz * 2.3]);
      }
      const canopy = new THREE.ConeGeometry(3.4, 1.3, 4, 1, true);
      canopy.rotateY(Math.PI / 4);
      k.raw(roof, canopy, [x, G + 3.25, z]);
      k.box(roof, [4.8, 0.3, 0.04], [x, G + 2.45, z - 2.4]);
      // A tool chest and a workbench under each.
      k.box(DRESS.red, [0.9, 1.0, 0.5], [x - 1.2, G + 0.5, z + 1.6]);
      k.box(DRESS.plank, [1.8, 0.08, 0.7], [x + 0.8, G + 0.9, z + 1.6]);
      k.box(DRESS.darkSteel, [1.7, 0.85, 0.06], [x + 0.8, G + 0.45, z + 1.92]);
    }
    for (const [x, z] of [
      [p.x - 8, p.z - 6],
      [p.x + 8, p.z - 6],
    ]) {
      k.box(DRESS.white, [8, 2.6, 2.5], [x, G + 1.9, z]);
      k.box(DRESS.blue, [8.02, 0.4, 2.52], [x, G + 1.2, z]);
      for (const wx of [-1, 1]) {
        const tire = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14);
        tire.rotateX(Math.PI / 2);
        k.raw(DRESS.tire, tire, [x + wx * 0.6, G + 0.4, z + 1.2]);
        const tire2 = tire.clone();
        k.raw(DRESS.tire, tire2, [x + wx * 0.6, G + 0.4, z - 1.2]);
      }
      k.beam(DRESS.darkSteel, [x - 4, G + 0.55, z], [x - 5.6, G + 0.5, z], 0.12);
      k.solid([8, 3.2, 2.6], [x, G + 1.6, z]);
    }
    // Tyre racks.
    for (let i = 0; i < 4; i++) k.cylinder(DRESS.tire, 0.4, 0.4, 0.3, [p.x - 2 + i * 0.95, G + 0.4, p.z - 13], 14);
    k.box(DRESS.galv, [4.2, 0.06, 0.8], [p.x - 0.6, G + 0.05, p.z - 13]);
    k.solid([4.2, 0.8, 0.8], [p.x - 0.6, G + 0.4, p.z - 13]);
  }

  return { busLabels };
}

/* ------------------------------ junk cars --------------------------------- */

/**
 * A wrecked car's parts (car-local: length along z, on the ground), as
 * merged geometry per material key: dented panels, rust, a missing door,
 * broken glass, a flat tyre. `crushed` is the same car squashed flat.
 * The body key "paint|#ffffff|0.85" is tinted per car (instance colours).
 */
export const JUNK_BODY_KEY = "paint|#ffffff|0.85";
export function junkCarParts(k: Kit, crushed: boolean) {
  const rust = "paint|#7a3b1a|1",
    hole = "paint|#191714|1",
    glass = "paint|#2a3238|0.25|0.2",
    bumper = "steel|#9aa0a6";
  if (!crushed) {
    k.box(JUNK_BODY_KEY, [1.9, 0.62, 4.2], [0, 0.55, 0], { rot: [0.02, 0, 0.03] });
    k.box(JUNK_BODY_KEY, [1.68, 0.52, 2.0], [0.03, 1.1, -0.25], { rot: [0, 0.04, -0.07] });
    k.box(JUNK_BODY_KEY, [1.85, 0.12, 1.2], [0, 0.93, 1.45], { rot: [0.2, 0, 0.06] });
    k.box(JUNK_BODY_KEY, [1.8, 0.08, 0.9], [0, 0.98, -1.75], { rot: [-0.3, 0, 0] });
    k.box(glass, [1.5, 0.42, 0.04], [0.02, 1.12, 0.76], { rot: [-0.45, 0, -0.07] });
    for (const sx of [-1, 1]) k.box(glass, [0.03, 0.36, 1.6], [sx * 0.85, 1.14, -0.25]);
    k.box(hole, [0.04, 0.5, 0.95], [0.955, 0.72, -0.1]);
    for (const [x, y, z, w, h, d] of [
      [-0.96, 0.6, 0.9, 0.03, 0.32, 0.8],
      [0.96, 0.45, 1.4, 0.03, 0.25, 0.6],
      [0, 1.0, 1.3, 0.7, 0.03, 0.5],
      [-0.96, 0.55, -1.4, 0.03, 0.3, 0.9],
      [0.2, 1.37, -0.4, 0.8, 0.03, 0.6],
    ] as const)
      k.box(rust, [w, h, d], [x, y, z]);
    k.box(bumper, [1.9, 0.18, 0.12], [0, 0.42, 2.12], { rot: [0, 0, 0.18] });
    k.box(bumper, [1.9, 0.18, 0.12], [0, 0.45, -2.12]);
    for (const [sx, sz, flat] of [
      [-1, 1, 0],
      [1, 1, 0],
      [-1, -1, 1],
      [1, -1, 0],
    ] as const) {
      const t = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
      t.rotateZ(Math.PI / 2);
      if (flat) t.scale(1, 0.75, 1);
      k.raw("paint|#151515|0.95", t, [sx * 0.84, flat ? 0.24 : 0.32, sz * 1.35]);
    }
  } else {
    k.box(JUNK_BODY_KEY, [2.08, 0.2, 4.35], [0, 0.12, 0], { rot: [0.01, 0, 0.02] });
    k.box(JUNK_BODY_KEY, [1.95, 0.08, 2.2], [0.05, 0.25, -0.25], { rot: [0, 0.06, 0.03] });
    k.box(JUNK_BODY_KEY, [2.0, 0.06, 1.3], [0, 0.22, 1.55], { rot: [0.05, 0.1, 0] });
    k.box(glass, [1.7, 0.03, 0.7], [0.05, 0.3, 0.6]);
    k.box(hole, [0.04, 0.14, 0.95], [1.04, 0.15, -0.1]);
    for (const [x, z, w, d] of [
      [-0.5, 0.9, 0.6, 0.7],
      [0.6, -1.3, 0.5, 0.9],
      [0.1, 1.7, 0.7, 0.4],
    ] as const)
      k.box(rust, [w, 0.02, d], [x, 0.27, z]);
    k.box(bumper, [2.0, 0.08, 0.15], [0, 0.08, 2.2], { rot: [0, 0.2, 0] });
    for (const [sx, sz] of [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ] as const) {
      const t = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14);
      t.rotateZ(Math.PI / 2 + sx * 1.1);
      t.scale(1, 0.7, 1);
      k.raw("paint|#151515|0.95", t, [sx * 1.0, 0.13, sz * 1.4]);
    }
  }
}
