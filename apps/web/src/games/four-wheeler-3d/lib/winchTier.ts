/**
 * Winch upgrades, one per ride (lib/parts.ts "winch-stock", "winch-hd",
 * "winch-super"). Hank: "customize it to be super strong. Then it can pull
 * you out of anything, or it can pull any tree down or anything down, or any
 * car out of any mud."
 *
 * Pure rules; components/Winch.tsx applies them.
 */
import type { FleetVehicle } from "./adventureTypes";
import { hasPart } from "./parts";
import type { Anchor } from "./winch";

export type WinchTier = "stock" | "hd" | "super";

export const WINCH_TIERS: Record<WinchTier, { pull: number; cable: number; drum: number; wire: number }> = {
  /** What every ride has. */
  stock: { pull: 1, cable: 30, drum: 1, wire: 1 },
  /** About twice the pull and a longer cable. */
  hd: { pull: 2, cable: 45, drum: 1.35, wire: 1.5 },
  /** Pulls anything. */
  super: { pull: 25, cable: 60, drum: 1.7, wire: 2.1 },
};

export const WEAK_WINCH_HINT = "Your winch isn't strong enough. Get a 💪 Super Winch at the Custom Garage!";
export const TOO_IMPORTANT_HINT = "That's too important to pull down!";
export const TREE_DOWN_HINT = "💪 CRACK! Your Super Winch pulled the tree down!";
export const ROCK_DOWN_HINT = "💪 Your Super Winch ripped that rock right out!";
export const RIGHTED_HINT = "💪 Your Super Winch pulled your ride back onto its wheels!";

/** Which winch this ride has on its bumper. */
export function winchTier(ride: Pick<FleetVehicle, "parts"> | null | undefined): WinchTier {
  if (hasPart(ride, "winch-super")) return "super";
  if (hasPart(ride, "winch-hd")) return "hd";
  return "stock";
}

/** How hard this ride's winch pulls, in newtons, from its base pull. */
export function tierPull(basePull: number, tier: WinchTier): number {
  return Math.max(0, basePull) * WINCH_TIERS[tier].pull;
}

/** How long the cable reaches, meters. */
export function tierCable(tier: WinchTier): number {
  return WINCH_TIERS[tier].cable;
}

/**
 * The pull that actually goes to work. A Super Winch always pulls at least
 * what is needed once it has spooled up, so it gets you out of anything.
 */
export function effectivePull(force: number, needed: number, tier: WinchTier, spooled: boolean): number {
  if (tier === "super" && spooled && force > 0) return Math.max(force, needed);
  return force;
}

/** Ids of swamp cypresses: the swamp's winch anchors, never pulled down. */
const PROTECTED_PREFIXES = ["swamp-tree:"];

/**
 * What winching in on a tree or rock does with this winch: pull it down
 * (Super only, ordinary scenery), refuse ("too important") or just tow you
 * over to it like today.
 */
export function anchorPull(tier: WinchTier, anchor: Pick<Anchor, "kind" | "id">): "down" | "protected" | "tow" {
  if (anchor.kind !== "tree" && anchor.kind !== "rock") return "tow";
  if (tier !== "super") return "tow";
  if (PROTECTED_PREFIXES.some((p) => anchor.id.startsWith(p))) return "protected";
  return "down";
}

/** Seconds of hard pulling before a tree creaks over. */
export const TREE_PULL_SECONDS = 1.6;

/** How long a pulled-down tree lies on the ground, meters (a tall one). */
export function fallenTreeLength(scale: number): number {
  return 9 * Math.max(0.5, scale);
}

type Box = { x: number; z: number; halfX: number; halfZ: number; heading: number };

/** Closest distance from a point to the trunk segment. */
function segmentGap(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax,
    dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** True when a trunk falling along `heading` would land on the ride (within half a meter). */
export function trunkHitsRide(tree: { x: number; z: number }, heading: number, length: number, ride: Box): boolean {
  // The lying trunk starts a little past the stump (where the tree tips).
  const ax = tree.x + Math.sin(heading) * 1,
    az = tree.z + Math.cos(heading) * 1;
  const bx = tree.x + Math.sin(heading) * length,
    bz = tree.z + Math.cos(heading) * length;
  // Sample the ride's footprint: corners, edge middles and center.
  const c = Math.cos(ride.heading),
    s = Math.sin(ride.heading);
  // Keep half a meter clear of the body.
  const reach = 0.5;
  for (const u of [-1, 0, 1])
    for (const v of [-1, -0.5, 0, 0.5, 1]) {
      const lx = u * ride.halfX,
        lz = v * ride.halfZ;
      const px = ride.x + lx * c + lz * s,
        pz = ride.z - lx * s + lz * c;
      if (segmentGap(px, pz, ax, az, bx, bz) < reach) return true;
    }
  return false;
}

/**
 * Which way a tree the Super Winch pulls down falls: straight away from the
 * ride along the cable line, so it never lands on it. If something odd makes
 * that unsafe, try the sides, then the far diagonals.
 */
export function treeFallHeading(tree: { x: number; z: number }, ride: Box, length: number): number {
  const away = Math.atan2(tree.x - ride.x, tree.z - ride.z);
  for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
    const h = away + turn;
    if (!trunkHitsRide(tree, h, length, ride)) return h;
  }
  return away;
}

/**
 * Winch in while the ride lies on its roof or side: a Super Winch hauls it
 * back onto its wheels ("right"); a smaller one just says it can't ("weak").
 * `upY` is how upright it is (1 on its wheels, -1 on its roof).
 */
export function flipRescue(tier: WinchTier, reeling: boolean, upY: number, sinceLast: number): "right" | "weak" | null {
  if (!reeling || upY >= 0.3 || sinceLast < 3) return null;
  return tier === "super" ? "right" : "weak";
}
