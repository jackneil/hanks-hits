/**
 * The Mudfest Swamp.
 *
 * Hank: "At the Mudfest, there is a swamp that you can drive in, and it's
 * super muddy and easy to get stuck in. The monster truck and things with
 * the big, big, big tires can go all the way through it and make it look
 * just like a real swamp."
 *
 * A low basin in the middle of the park, south of the main bog: dark swamp
 * water over very deep, sticky mud. The rules:
 *
 * - Only monster-class rides (the Monster Truck, or anything on monster
 *   shocks) and rides on the giant mud tires (paddles, or the Mud Shop's 54"
 *   and 66" tires) churn all the way through, slowly but steadily.
 * - Everything else bogs down to the axles almost straight away and needs a
 *   winch: hook a cypress tree on the shore and winch out.
 * - Snorkel matters: in the deep middle the water is over the air intake of
 *   any ride that is not a monster, so without a snorkel the engine gulps
 *   swamp water and stalls.
 *
 * Pure shape and rules so tests can check them. lib/terrain.ts carves the
 * basin (`swampGround`), lib/stuck.ts turns it into a pit (`swampPitCore`),
 * components/MudfestSwamp.tsx draws it.
 */
import type { Vec2 } from "./landmarks";
import { fittedInSlot, hasPart, tireSize } from "./parts";

export const MUDFEST_SWAMP = {
  x: -978,
  z: -730,
  /** Half size across (world x) and along (world z), meters. */
  halfX: 40,
  halfZ: 26,
  /** The swamp water surface, world height. */
  water: 0.9,
  /** Water depth over the soft bottom in the middle, meters. */
  depth: 1.3,
} as const;

/** The low bank that rings the water, as a share of the size past the shore. */
const BANK = 0.15;
/** Where the basin has blended back into the land, as a share of the size. */
const BLEND_END = 1.4;
/** The bank stands this far over the water before the land takes over. */
const RIM = 0.3;

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/**
 * How far out a point is: 0 in the middle, 1 on the waterline, more on land.
 * The shoreline wobbles so it never looks like a drawn oval.
 */
export function swampReach(x: number, z: number): number {
  const dx = (x - MUDFEST_SWAMP.x) / MUDFEST_SWAMP.halfX,
    dz = (z - MUDFEST_SWAMP.z) / MUDFEST_SWAMP.halfZ;
  const a = Math.atan2(dz, dx);
  const wobble = 1 + 0.07 * Math.sin(3 * a + 0.6) + 0.05 * Math.sin(5 * a + 2.1);
  return Math.hypot(dx, dz) / wobble;
}

/** The farthest any part of the basin reaches from the middle, meters. */
export const SWAMP_EXTENT = Math.max(MUDFEST_SWAMP.halfX, MUDFEST_SWAMP.halfZ) * BLEND_END * 1.13;

/** The soft bottom (or the bank) at a reach, world height. */
function basinFloor(r: number): number {
  return (
    MUDFEST_SWAMP.water -
    MUDFEST_SWAMP.depth * (1 - smooth(0.45, 1, r)) +
    RIM * smooth(1, 1 + BANK, r)
  );
}

/**
 * The ground with the swamp carved in: `land` is the height the terrain
 * would have without it. Out past the bank it eases back to the land.
 */
export function swampGround(x: number, z: number, land: number): number {
  const r = swampReach(x, z);
  if (r >= BLEND_END) return land;
  const floor = basinFloor(r);
  if (r <= 1 + BANK) return floor;
  return floor + (land - floor) * smooth(1 + BANK, BLEND_END, r);
}

/** True on the swamp water. */
export function inSwamp(x: number, z: number): boolean {
  return swampReach(x, z) < 1;
}

/** Swamp water depth at a point, meters (0 on land). */
export function swampWaterDepth(x: number, z: number): number {
  const r = swampReach(x, z);
  if (r >= 1) return 0;
  return Math.max(0, MUDFEST_SWAMP.water - basinFloor(r));
}

/** 0 at the waterline, 1 in the deep middle: how far into the swamp. */
export function swampPitCore(x: number, z: number): number {
  const r = swampReach(x, z);
  if (r >= 1) return 0;
  return Math.min(1, (1 - r) / 0.55);
}

/** A ride, as far as the swamp cares. */
type Ride = { type: string; parts?: readonly string[] } | null | undefined;

/** The Monster Truck, or anything standing on monster truck shocks. */
export function monsterClass(ride: Ride): boolean {
  if (!ride) return false;
  return ride.type === "monster" || hasPart({ parts: [...(ride.parts ?? [])] }, "lift-monster");
}

/** The smallest Mud Shop tire that counts as giant, inches. */
export const GIANT_TIRE = 54;

/** True for rides that can churn all the way through the swamp. */
export function swampPasses(ride: Ride): boolean {
  if (!ride) return false;
  if (monsterClass(ride)) return true;
  const fitted = { parts: [...(ride.parts ?? [])] };
  if (fittedInSlot(fitted, "tires") === "tires-paddle") return true;
  return (tireSize(fitted)?.inches ?? 0) >= GIANT_TIRE;
}

/** Deeper than this share of the way in, the water is over the air intake. */
export const FLOOD_CORE = 0.55;

/** True for rides whose engine gulps swamp water in the deep middle. */
export function swampFloods(ride: Ride): boolean {
  if (!ride) return false;
  if (monsterClass(ride)) return false;
  return !hasPart({ parts: [...(ride.parts ?? [])] }, "snorkel");
}

/** Share of its normal push and top speed a ride keeps in the swamp. */
export function swampSpeed(ride: Ride): number {
  return swampPasses(ride) ? 0.55 : 0.3;
}

export const SWAMP_HINTS = {
  stuck: "🐸 Too deep! Only monster trucks and giant mud tires make it through the swamp. Winch out to a tree.",
  flooded: "🐸 Glug glug! Swamp water got in the engine. Put a snorkel on at the Mud Shop. Winch out to a tree.",
  enter: "🐸 The Mudfest Swamp! Keep it moving, it gets really deep.",
  dried: "🔧 Engine dried out! Vroom, you are good to go.",
} as const;

// ---------------------------------------------------------------------------
// What stands in and around it (components/MudfestSwamp.tsx draws these).
// ---------------------------------------------------------------------------

/** A small deterministic random, so the swamp looks the same every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A point at a reach and angle around the swamp. */
export function swampPoint(reach: number, angle: number): Vec2 {
  const wobble = 1 + 0.07 * Math.sin(3 * angle + 0.6) + 0.05 * Math.sin(5 * angle + 2.1);
  return {
    x: MUDFEST_SWAMP.x + Math.cos(angle) * reach * wobble * MUDFEST_SWAMP.halfX,
    z: MUDFEST_SWAMP.z + Math.sin(angle) * reach * wobble * MUDFEST_SWAMP.halfZ,
  };
}

export type SwampTree = Vec2 & { scale: number; lean: number; id: string };

/**
 * Bald cypress trees: a ring on the banks and in the shallows, plus a few
 * out in the water. Every one is a winch anchor (components/Winch.tsx).
 */
export const SWAMP_TREES: readonly SwampTree[] = (() => {
  const r = rng(7);
  const out: SwampTree[] = [];
  const ring = 16;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2 + (r() - 0.5) * 0.25;
    const reach = 0.92 + r() * 0.2;
    // Leave a clear way in on every side (west, east, north and south) for
    // driving straight across: a trunk on the bank stops a truck dead.
    if (Math.abs(Math.sin(a)) < 0.3 || Math.abs(Math.cos(a)) < 0.3) continue;
    const p = swampPoint(reach, a);
    out.push({ ...p, scale: 0.85 + r() * 0.45, lean: (r() - 0.5) * 0.12, id: `swamp-tree:${i}` });
  }
  // A few standing out in the water, well apart, so a stuck ride in the
  // middle has something closer to winch to.
  for (const [reach, a] of [
    [0.55, 0.4],
    [0.6, 2.3],
    [0.5, 4.1],
    [0.62, 5.4],
  ] as const) {
    const p = swampPoint(reach, a);
    out.push({ ...p, scale: 0.8 + r() * 0.3, lean: (r() - 0.5) * 0.1, id: `swamp-tree:water-${out.length}` });
  }
  return out;
})();

/** The trees near a spot, as winch anchors. */
export function swampTreesNear(at: Vec2, range: number): SwampTree[] {
  return SWAMP_TREES.filter((t) => Math.abs(t.x - at.x) < range && Math.abs(t.z - at.z) < range);
}

export type SwampLog = Vec2 & { heading: number; length: number; sink: number };
/** Half-sunk logs and stumps. */
export const SWAMP_LOGS: readonly SwampLog[] = (() => {
  const r = rng(19);
  const out: SwampLog[] = [];
  for (let i = 0; i < 7; i++) {
    const p = swampPoint(0.3 + r() * 0.6, r() * Math.PI * 2);
    out.push({ ...p, heading: r() * Math.PI, length: 4 + r() * 4, sink: 0.4 + r() * 0.4 });
  }
  return out;
})();
export const SWAMP_STUMPS: readonly (Vec2 & { scale: number })[] = (() => {
  const r = rng(23);
  return Array.from({ length: 16 }, () => ({ ...swampPoint(0.35 + r() * 0.62, r() * Math.PI * 2), scale: 0.7 + r() * 0.6 }))
    // Keep both lanes straight across clear (stumps are solid).
    .filter((p) => Math.abs(p.z - MUDFEST_SWAMP.z) > 7 && Math.abs(p.x - MUDFEST_SWAMP.x) > 7)
    .slice(0, 9);
})();

/** The trees, stumps and logs a ride bumps into: solid things in the swamp. */
export function swampSolidsClear(x: number, z: number, gap: number): boolean {
  for (const t of SWAMP_TREES) if (Math.hypot(t.x - x, t.z - z) < gap) return false;
  for (const s of SWAMP_STUMPS) if (Math.hypot(s.x - x, s.z - z) < gap) return false;
  return true;
}

/** Random-but-fixed spots for plants, used by the drawing code. */
export function swampScatter(seed: number, count: number, minReach: number, maxReach: number): (Vec2 & { r: number; a: number })[] {
  const r = rng(seed);
  return Array.from({ length: count }, () => {
    const reach = minReach + r() * (maxReach - minReach),
      a = r() * Math.PI * 2;
    return { ...swampPoint(reach, a), r: r(), a };
  });
}
