/**
 * MUDFEST: Hank's mud park, out in the southwest country.
 *
 * "Put an area called Mudfest. There's a sign that says Mudfest. There's a
 * bunch of land, and it's all just muddy. There are muddy trails. There's a
 * muddy hill that you can try to go up. At the top of the muddy hill, there
 * should be a winch... There should be a car wash there too. There should be
 * a campground."
 *
 * Everything here is plain numbers so the world, the GPS and the tests all
 * read the same layout. A dirt road (a spoke off the lake ring road, see
 * lib/terrain.ts) brings you to the entrance pad with the sign and the car
 * wash. Past it: a big main bog with bleachers, a smaller bog, a deep
 * get-stuck pit, a rutted trail loop with puddles, a steep muddy hill with a
 * winch tower on top, and a campground on its own flat pad.
 */

import type { Vec2 } from "./landmarks";

/** The middle of the park and how far it reaches (a square, half size). */
export const MUDFEST_CENTER: Vec2 = { x: -1020, z: -700 };
export const MUDFEST_HALF = 135;

/** Flat pads the terrain levels out (lib/terrain.ts reads these). */
export const MUDFEST_PADS = {
  /** The entrance: the road ends here, with the sign and the car wash. */
  entrance: { x: -918, z: -628, half: 18, skirt: 10 },
  /** The campground: its own flat ground with a gravel loop. */
  campground: { x: -1105, z: -615, half: 26, skirt: 10 },
} as const;

/**
 * The big roadside MUDFEST sign, on the right-hand shoulder 12 m off the
 * road, just before the gate. It faces back up the road toward the lake,
 * turned a little toward the road, so you read it driving in.
 */
export const MUDFEST_SIGN = {
  x: -898,
  z: -629,
  heading: Math.atan2(0.51, 0.86),
} as const;

/**
 * Mudfest Row: just east of the park gate, three businesses on their own
 * flat pads, north to south: Muddy's (the mud-themed Bucky's, lot center and
 * yaw for lib/buckys.ts), the Mudfest Mud Shop, and Mudfest Mud Trucks.
 */
export const MUDDYS_LOT = { x: -838, z: -655, yaw: 0 } as const;
// The shop and the dealer face west, toward the park gate (lot +z = west).
export const MUD_SHOP = { x: -840, z: -720, yaw: -Math.PI / 2 } as const;
export const MUD_DEALER = { x: -840, z: -778, yaw: -Math.PI / 2 } as const;
/** Where each Mudfest Row driveway meets its lot (the front edge). */
export const MUDFEST_ROW_FRONTS = {
  muddys: { x: MUDDYS_LOT.x, z: MUDDYS_LOT.z + 28 },
  // The shop's driveway runs right up to its roll-up doors.
  mudShop: { x: MUD_SHOP.x - 10, z: MUD_SHOP.z },
  mudDealer: { x: MUD_DEALER.x - 29, z: MUD_DEALER.z },
} as const;
/** Flat ground the terrain levels for Mudfest Row (lib/terrain.ts). */
export const MUDFEST_ROW_PADS = [
  // Wide skirts: the ground here rolls, so the pads ease into it gently
  // instead of standing on steep banks.
  // The shop and the dealer face the gate, where the land is low; the hill
  // rises behind them. Their pads sit at the height of the ground out front
  // (`levelAt`), so you drive straight onto them with no drop, and the
  // rising ground is cut back behind the buildings instead.
  { x: MUDDYS_LOT.x, z: MUDDYS_LOT.z, half: 34, skirt: 22 },
  { x: MUD_SHOP.x, z: MUD_SHOP.z, half: 22, skirt: 22, levelAt: { x: MUD_SHOP.x - 50, z: MUD_SHOP.z } },
  { x: MUD_DEALER.x, z: MUD_DEALER.z, half: 26, skirt: 24, levelAt: { x: MUD_DEALER.x - 60, z: MUD_DEALER.z } },
] as const;

/**
 * Where a ride bought at Mud Trucks is handed over: the store's grant adds
 * 5 to 13 m east and 7 m south of this point, which lands in the open front
 * strip of the lot, between the sign and the first row of rides.
 */
export const MUD_DEALER_PICKUP = { x: MUD_DEALER.x - 23, z: MUD_DEALER.z - 19 } as const;

/** The Mudfest car wash bay (same rollover wash as home, along world Z). */
export const MUDFEST_CAR_WASH: Vec2 = { x: -932, z: -620 };

// ---------------------------------------------------------------------------
// The muddy hill
// ---------------------------------------------------------------------------

/**
 * A steep, round mud hill: flat on top (so a ride can stop by the winch
 * tower), then a smooth fall to the ground. About 16 m tall with its
 * steepest face near 32 degrees: too steep and too slick to drive up.
 */
export const MUDFEST_HILL = {
  x: -1065,
  z: -790,
  height: 16,
  /** Where the slope meets the ground. */
  radius: 52,
  /** The flat top. */
  top: 13,
} as const;

/** Which way is "down the hill" toward the park (unit, on the ground). */
const DOWN = (() => {
  const dx = MUDFEST_CENTER.x - MUDFEST_HILL.x,
    dz = MUDFEST_CENTER.z - MUDFEST_HILL.z,
    l = Math.hypot(dx, dz);
  return { x: dx / l, z: dz / l };
})();

/** The steel winch tower on the hilltop, a little past the middle. */
export const HILL_TOWER: Vec2 = {
  x: MUDFEST_HILL.x - DOWN.x * 6,
  z: MUDFEST_HILL.z - DOWN.z * 6,
};
/**
 * The hook post at the bottom, where you hook up to be reeled up. It stands
 * 5 m to the side of the straight line up the hill, so a ride parked in
 * front of the hill is never dragged into the post by the cable.
 */
export const HILL_HOOK_POST: Vec2 = {
  x: MUDFEST_HILL.x + DOWN.x * (MUDFEST_HILL.radius + 4) - DOWN.z * 5,
  z: MUDFEST_HILL.z + DOWN.z * (MUDFEST_HILL.radius + 4) + DOWN.x * 5,
};
/** Where the winch stops pulling: on the flat top, in front of the tower. */
export const HILL_PULL_END: Vec2 = {
  x: MUDFEST_HILL.x + DOWN.x * 3,
  z: MUDFEST_HILL.z + DOWN.z * 3,
};
/** Down-slope direction, for laying the cable and aiming the pull. */
export const HILL_DOWN = DOWN;

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/** Extra ground height the hill adds at a point, meters (0 off the hill). */
export function mudfestHillHeight(x: number, z: number): number {
  const d = Math.hypot(x - MUDFEST_HILL.x, z - MUDFEST_HILL.z);
  if (d >= MUDFEST_HILL.radius) return 0;
  return MUDFEST_HILL.height * (1 - smooth(MUDFEST_HILL.top, MUDFEST_HILL.radius, d));
}

/** True on the hill's muddy slope (and its top), where grip is almost gone. */
export function onMudfestHill(x: number, z: number): boolean {
  return Math.hypot(x - MUDFEST_HILL.x, z - MUDFEST_HILL.z) < MUDFEST_HILL.radius;
}

/**
 * Tire grip multiplier on the hill. Wet clay on a steep face: most rides
 * spin and slide back down. A little better on the flat top.
 */
export function hillGrip(x: number, z: number): number {
  const d = Math.hypot(x - MUDFEST_HILL.x, z - MUDFEST_HILL.z);
  if (d >= MUDFEST_HILL.radius) return 1;
  return d < MUDFEST_HILL.top ? 0.6 : 0.3;
}

// ---------------------------------------------------------------------------
// Mud: bogs, a deep pit and the trail loop (become MUD_PATCHES entries)
// ---------------------------------------------------------------------------

export type MudfestPatch = {
  x: number;
  z: number;
  radius: number;
  deep?: boolean;
  trail?: boolean;
};

/** The main bog, where everybody watches from the bleachers. */
export const MUDFEST_MAIN_BOG: MudfestPatch = { x: -985, z: -680, radius: 16 };
export const MUDFEST_BOGS: readonly MudfestPatch[] = [
  MUDFEST_MAIN_BOG,
  { x: -1110, z: -700, radius: 11 },
  // The Mudfest swamp hole: deep, get-stuck mud.
  { x: -1128, z: -760, radius: 9, deep: true },
];

/** Spectator bleachers on the north edge of the main bog, facing it. */
export const MUDFEST_BLEACHERS = {
  x: MUDFEST_MAIN_BOG.x,
  z: MUDFEST_MAIN_BOG.z + MUDFEST_MAIN_BOG.radius + 9,
  /** Facing -z, toward the bog. */
  heading: Math.PI,
} as const;

/** Keep-out circles the trail must not cut through. */
function trailBlocked(x: number, z: number): boolean {
  const pads = Object.values(MUDFEST_PADS);
  for (const p of pads)
    if (Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < p.half + p.skirt + 4)
      return true;
  if (Math.hypot(x - MUDFEST_HILL.x, z - MUDFEST_HILL.z) < MUDFEST_HILL.radius + 6)
    return true;
  for (const b of MUDFEST_BOGS)
    if (Math.hypot(x - b.x, z - b.z) < b.radius + 10) return true;
  if (Math.hypot(x - MUDFEST_BLEACHERS.x, z - MUDFEST_BLEACHERS.z) < 12) return true;
  if (Math.hypot(x - HILL_HOOK_POST.x, z - HILL_HOOK_POST.z) < 8) return true;
  return false;
}

/**
 * The trail loop: an egg-shaped loop around the park, wobbling a little so
 * it reads as a ridden-in trail rather than a drawn circle. Points every
 * TRAIL_STEP meters; each one becomes a small trail mud patch.
 */
export const TRAIL_STEP = 9.5;
export const TRAIL_PATCH_RADIUS = 4;
export function mudfestTrailPath(): Vec2[] {
  const points: Vec2[] = [];
  const rx = 112,
    rz = 100;
  // Walk the loop by arc length.
  const samples = 2000;
  let last: Vec2 | null = null;
  for (let i = 0; i <= samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const wobble = 1 + 0.06 * Math.sin(a * 5) + 0.04 * Math.sin(a * 3 + 1);
    const p = {
      x: MUDFEST_CENTER.x + Math.cos(a) * rx * wobble,
      z: MUDFEST_CENTER.z + Math.sin(a) * rz * wobble,
    };
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) >= TRAIL_STEP) {
      points.push(p);
      last = p;
    }
  }
  // Drop the last point if it crowds the first.
  if (points.length > 2) {
    const first = points[0],
      end = points[points.length - 1];
    if (Math.hypot(first.x - end.x, first.z - end.z) < TRAIL_STEP) points.pop();
  }
  return points;
}

/** The trail patches: the loop, minus anything that runs into a feature. */
export const MUDFEST_TRAIL: readonly MudfestPatch[] = mudfestTrailPath()
  .filter((p) => !trailBlocked(p.x, p.z))
  .map((p) => ({ ...p, radius: TRAIL_PATCH_RADIUS, trail: true }));

/** Every Mudfest mud patch, for lib/activities.ts MUD_PATCHES. */
export const MUDFEST_MUD: readonly MudfestPatch[] = [
  ...MUDFEST_BOGS,
  ...MUDFEST_TRAIL,
  // The hill itself is one big slick of wet clay (painted brown, shallow).
  { x: MUDFEST_HILL.x, z: MUDFEST_HILL.z, radius: MUDFEST_HILL.radius, trail: true },
];

/**
 * Markers along the trail (hay bales, tire stacks, flags), a few meters to
 * the outside of the loop, every few trail points.
 */
export type TrailMarker = Vec2 & { kind: "hay" | "tires" | "flag"; heading: number };
export const MUDFEST_MARKERS: readonly TrailMarker[] = MUDFEST_TRAIL.filter(
  (_, i) => i % 3 === 0,
).map((p, i) => {
  const out = Math.atan2(p.z - MUDFEST_CENTER.z, p.x - MUDFEST_CENTER.x);
  const kinds = ["hay", "tires", "flag"] as const;
  return {
    x: p.x + Math.cos(out) * 7,
    z: p.z + Math.sin(out) * 7,
    kind: kinds[i % 3],
    heading: out,
  };
});

/**
 * True where Mudfest's open ground is churned-up mud: everywhere inside the
 * park except the gravel campground pad and the entrance pad (sign, car wash).
 */
export function mudfestMuddy(x: number, z: number): boolean {
  if (!inMudfest(x, z)) return false;
  for (const p of Object.values(MUDFEST_PADS))
    if (Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < p.half) return false;
  return true;
}

/** True anywhere inside the park square. */
export function inMudfest(x: number, z: number): boolean {
  return (
    Math.abs(x - MUDFEST_CENTER.x) <= MUDFEST_HALF &&
    Math.abs(z - MUDFEST_CENTER.z) <= MUDFEST_HALF
  );
}
