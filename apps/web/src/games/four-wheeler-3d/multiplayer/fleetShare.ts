/**
 * Multiplayer: what of your fleet the other players see, how their rides are
 * drawn, where their person sits, and how two bodies that start inside each
 * other are eased apart. Pure functions (no React, no physics), so the rules
 * are unit tested.
 *
 * Hank: "The cars should not be on top of each other when you buy them...
 * the cars and people should not go through each other. You should always be
 * able to see each other's person on the vehicle or inside of the vehicle,
 * and you should be able to see the vehicle."
 */
import type { AdventureProgress } from "../lib/adventureTypes";
import { OFFERS, isAirVehicle, isTrailer, isWaterVehicle } from "../lib/catalog";
import { militarySpec } from "../lib/armyCatalog";
import { RV_TRAILER_SPECS } from "../lib/rvTownData";
import { VEHICLE_IDS } from "../lib/vehicles";
import { LIMITS, type FleetEntry } from "./protocol";
import { isLentRide, isVisitorRide } from "../lib/borrowedRides";

/** Rides parked this close to you are shared with the room, meters. */
export const SHARE_RANGE = 150;
/** Other players' parked rides are drawn this far away, like your own (components/Fleet.tsx). */
export const REMOTE_FLEET_DRAW = 240;

// ---------------------------------------------------------------------------
// Your parked rides, as the room sees them.
// ---------------------------------------------------------------------------

const keys = new Map<string, string>();
let nextKey = 0;
/** A short per-session key for one of your rides. Your fleet ids never leave. */
export function fleetKey(fleetId: string): string {
  let key = keys.get(fleetId);
  if (!key) {
    key = (nextKey++ % 2_000_000_000).toString(36).slice(0, 6);
    keys.set(fleetId, key);
  }
  return key;
}
/** The fleet id behind a key you sent (for door and seat events on your own rides). */
export function fleetIdForKey(key: string): string | null {
  for (const [id, k] of keys) if (k === key) return id;
  return null;
}
/** For tests: start the key counter again. */
export function resetFleetKeys() {
  keys.clear();
  nextKey = 0;
}

const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : fallback);
const PLAIN_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;

/**
 * The rides you share: parked ones near you (nearest first) and a trailer
 * you are towing (with its live pose), never the ride you are on (that one is
 * your own pose), never one loaded on a trailer, at most LIMITS.fleetShared.
 */
export function sharedFleet(
  a: Pick<AdventureProgress, "fleet" | "activeVehicleId">,
  me: { x: number; z: number },
  riding: boolean,
  live: (id: string) => { position: { x: number; y: number; z: number }; heading: number } | undefined = () => undefined,
): FleetEntry[] {
  const all = Object.values(a.fleet);
  const loaded = new Set(all.flatMap((v) => v.cargo ?? []));
  const active = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  const towing = riding && active?.hitch ? active.hitch : null;
  const out: (FleetEntry & { d: number })[] = [];
  for (const v of all) {
    if (riding && v.id === a.activeVehicleId) continue;
    if (loaded.has(v.id) || !PLAIN_ID.test(v.type)) continue;
    // A friend's ride you drove (theirs to share), and yours a friend drives (their pose is it).
    if (isVisitorRide(v.id) || isLentRide(v.id)) continue;
    const towed = v.id === towing;
    const at = (towed ? live(v.id) : undefined) ?? { position: v.position, heading: v.heading };
    if (![at.position.x, at.position.y ?? 0, at.position.z, at.heading].every(Number.isFinite)) continue;
    const d = Math.hypot(at.position.x - me.x, at.position.z - me.z);
    if (!towed && d > SHARE_RANGE) continue;
    out.push({
      k: fleetKey(v.id),
      r: v.type,
      p: hex(v.paint, "#e0241f"),
      ...(v.model && PLAIN_ID.test(v.model) ? { m: v.model } : {}),
      x: at.position.x,
      y: at.position.y ?? 0,
      z: at.position.z,
      h: at.heading,
      ...(towed ? { t: 1 as const } : {}),
      // A towed trailer always makes the list.
      d: towed ? -1 : d,
    });
  }
  return out
    .sort((x, y) => x.d - y.d)
    .slice(0, LIMITS.fleetShared)
    .map((entry) => {
      const copy: FleetEntry & { d?: number } = { ...entry };
      delete copy.d;
      return copy;
    });
}

// ---------------------------------------------------------------------------
// How another player's ride is drawn.
// ---------------------------------------------------------------------------

/** Every ride, trailer, implement and camper type the game sells or gives. */
export const KNOWN_FLEET_TYPES: ReadonlySet<string> = new Set([
  ...VEHICLE_IDS,
  ...OFFERS.filter((o) => ["vehicle", "trailer", "plow"].includes(o.kind)).map((o) => o.rideType ?? o.key),
  ...Object.keys(RV_TRAILER_SPECS),
]);

export type RemoteVisual = "army" | "transport" | "trailer" | "land" | "box";

/**
 * Which model draws a ride type. "box" is the fallback for a type this
 * version of the game does not know (a newer player's ride): a plain box in
 * their paint, so it is never invisible and never something you walk through.
 */
export function remoteVisual(type: string): RemoteVisual {
  if (militarySpec(type)) return "army";
  if (isWaterVehicle(type) || isAirVehicle(type)) return "transport";
  if (!KNOWN_FLEET_TYPES.has(type)) return "box";
  if (isTrailer(type) || RV_TRAILER_SPECS[type]) return "trailer";
  return "land";
}

// ---------------------------------------------------------------------------
// Where the other player's person is, on or in their ride.
// ---------------------------------------------------------------------------

/** Rides whose model already draws its rider when shown in full (AtvModel, bikes). */
const BUILT_IN_RIDERS: ReadonlySet<string> = new Set(["atv", "moto", "bike", "kids", "bmx", "cruiser", "mtb", "road", "ebike", "emtb", "supere"]);

export type RiderPlacement =
  | { kind: "built-in" }
  | { kind: "sit" | "stand"; at: [number, number, number] };

/**
 * Where to draw another player's person on their ride, in the ride's frame
 * (`half` is the ride's half size). Land rides with a cab or a saddle draw
 * their own driver; everything else gets a person in the cockpit (aircraft),
 * at the helm standing (boats), in the hatch (army vehicles) or on the seat.
 */
export function riderPlacement(type: string, half: [number, number, number], hasSeat: (type: string) => boolean): RiderPlacement {
  const army = militarySpec(type);
  const [, hy, hz] = half;
  if (army?.cls === "heli" || army?.cls === "jet" || isAirVehicle(type)) return { kind: "sit", at: [0, hy * 0.15, hz * 0.45] };
  if (army?.cls === "boat" || isWaterVehicle(type)) return { kind: "stand", at: [0, hy * 0.55, -hz * 0.3] };
  if (army) return { kind: "stand", at: [0, hy * 2 - 1.15, -hz * 0.1] };
  if (BUILT_IN_RIDERS.has(type) || hasSeat(type)) return { kind: "built-in" };
  return { kind: "sit", at: [0, hy * 0.2, -hz * 0.15] };
}

// ---------------------------------------------------------------------------
// Two bodies inside each other (someone appeared on top of you).
// ---------------------------------------------------------------------------

export type FlatBox = { x: number; z: number; halfX: number; halfZ: number };

/**
 * The smallest move that takes `me` out of `other` on the ground, along the
 * shorter axis (x or z), or null when they do not overlap. The game eases you
 * out along it over a few frames instead of letting physics fling you.
 */
export function pushOut(me: FlatBox, other: FlatBox): { x: number; z: number } | null {
  const dx = me.x - other.x,
    dz = me.z - other.z;
  const ox = me.halfX + other.halfX - Math.abs(dx),
    oz = me.halfZ + other.halfZ - Math.abs(dz);
  if (ox <= 0 || oz <= 0) return null;
  if (ox < oz) return { x: (dx >= 0 ? 1 : -1) * ox, z: 0 };
  return { x: 0, z: (dz >= 0 ? 1 : -1) * oz };
}

/**
 * Everyone starts with the same rides in the same garage spots. Another
 * player's parked ride sitting right where one of yours sits is not drawn,
 * not solid and offers no prompts in your game (yours is right there).
 */
export function sameSpotAsOwn(e: { x: number; z: number }, own: readonly { x: number; z: number }[]): boolean {
  return own.some((b) => Math.abs(b.x - e.x) < 0.75 && Math.abs(b.z - e.z) < 0.75);
}

/** How fast the push-out moves you, m/s: gentle, never a launch. */
export const PUSH_OUT_SPEED = 3;

/**
 * Should two bodies collide? Ground against ground and air against air do;
 * a flying aircraft and somebody on the ground pass (so a low pass never
 * knocks a kid over and a plane never snags on a car).
 */
export const shouldCollide = (meFlying: boolean, otherFlying: boolean) => meFlying === otherFlying;
