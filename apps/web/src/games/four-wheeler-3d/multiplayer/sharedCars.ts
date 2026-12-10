/**
 * Multiplayer shared cars: the rules the browser follows (pure functions, so
 * they are unit tested). The server checks the same things again
 * (server/hub.ts carMessage); the browser only uses these to show the right
 * buttons and to know where you sit.
 *
 * Hank: "He should be able to get in each other's car, open the trunk and
 * stuff, and do all the stuff that they can do with the car... You should
 * also be able to drive the car, even if you do not own the car."
 *
 * A ride is named by its owner's player id and its short key (`o`, `k`).
 * In other players' games it is the fleet id `mp-<owner>-<key>`.
 */
import type { FleetVehicle } from "../lib/adventureTypes";
import { DRIVER_SEAT, seatsFor, type FleetEntry, type PlayerState, type RoomKind } from "./protocol";

export type CarRef = { o: string; k: string };
export type SeatMaps = Record<string, Record<string, string>>;

export const carKey = (o: string, k: string) => `${o}:${k}`;
/** The fleet id another player's ride has in your game. */
export const remoteRideId = (o: string, k: string) => `mp-${o}-${k}`;
const REMOTE_ID = /^mp-([a-z0-9]{10})-([a-z0-9]{1,6})$/;
export function parseRemoteRideId(id: string): CarRef | null {
  const m = REMOTE_ID.exec(id);
  return m ? { o: m[1], k: m[2] } : null;
}

/** Where you sit right now (any ride, yours or a friend's), or null. */
export function seatOfPlayer(cars: SeatMaps, who: string | null): (CarRef & { seat: string }) | null {
  if (!who) return null;
  for (const [key, seats] of Object.entries(cars))
    for (const [seat, id] of Object.entries(seats))
      if (id === who) {
        const cut = key.indexOf(":");
        return { o: key.slice(0, cut), k: key.slice(cut + 1), seat };
      }
  return null;
}

/** Who is in the driver's seat of a ride, or null. */
export const driverOf = (cars: SeatMaps, o: string, k: string): string | null => cars[carKey(o, k)]?.[DRIVER_SEAT] ?? null;

/** True while somebody other than the owner drives this ride. */
export const lentOut = (cars: SeatMaps, o: string, k: string) => {
  const d = driverOf(cars, o, k);
  return d !== null && d !== o;
};

/**
 * May `me` take the driver's seat of this ride? The owner always may. In a
 * friends (PIN) game anyone may; in a game with everybody only when the owner
 * switched on "Let others drive". Never while somebody else is driving.
 */
export function mayDrive(
  room: RoomKind | null,
  lends: Record<string, string[]>,
  cars: SeatMaps,
  me: string,
  ride: CarRef,
): boolean {
  const driver = driverOf(cars, ride.o, ride.k);
  if (driver !== null && driver !== me) return false;
  if (ride.o === me) return true;
  return room === "friends" || Boolean(lends[ride.o]?.includes(ride.k));
}

/**
 * May `me` sit in a passenger seat of this ride? The owner always; anyone in
 * a friends (PIN) game; in a game with everybody only when the owner switched
 * on "Let others ride" (or "Let others drive").
 */
export function mayRide(
  room: RoomKind | null,
  lends: Record<string, string[]>,
  rideLends: Record<string, string[]>,
  me: string,
  ride: CarRef,
): boolean {
  if (ride.o === me || room === "friends") return true;
  return Boolean(lends[ride.o]?.includes(ride.k) || rideLends[ride.o]?.includes(ride.k));
}

/** The seats of a ride type nobody sits in (front first): the driver's seat only when `canDrive`, the others only when `canRide`. */
export function freeSeatsOf(type: string, seats: Record<string, string> | undefined, canDrive: boolean, canRide = true): string[] {
  return seatsFor(type).filter((s) => !seats?.[s] && (s === DRIVER_SEAT ? canDrive : canRide));
}

/** What the world says about a spot (the game's terrain, water and buildings; tests pass their own). */
export type RestWorld = {
  offMap: (x: number, z: number) => boolean;
  ground: (x: number, z: number) => number;
  /** Too deep for a land ride to be left there. */
  tooWet: (x: number, z: number) => boolean;
  /** Inside a building or another solid thing. */
  inSolid: (x: number, z: number) => boolean;
};

/**
 * Where your ride is after a friend drove it: where they stopped it, but only
 * a spot a ride can really be (on the map, on the ground, not in deep water
 * for a land ride, not inside a building). Anywhere else it goes back to
 * where you had parked it. A made-up spot from another game can never move
 * (or lose) your ride.
 */
export function restSpot(
  at: { x: number; y: number; z: number; h: number },
  land: boolean,
  parked: { x: number; y: number; z: number; h: number },
  world: RestWorld,
): { x: number; y: number; z: number; h: number; moved: boolean } {
  const ok =
    [at.x, at.y, at.z, at.h].every(Number.isFinite) &&
    !world.offMap(at.x, at.z) &&
    !(land && world.tooWet(at.x, at.z)) &&
    !world.inSolid(at.x, at.z);
  if (!ok) return { ...parked, moved: false };
  // On the ground (a boat on the water).
  const ground = world.ground(at.x, at.z);
  return { x: at.x, y: land ? ground : Math.max(0, ground), z: at.z, h: at.h, moved: true };
}

/**
 * Where a ride is right now, as everyone sees it: its driver's pose (a friend
 * driving it), its owner's pose (the owner on board), or where it is parked.
 */
export function ridePoseNow(
  ride: CarRef,
  cars: SeatMaps,
  poseOf: (playerId: string) => Pick<PlayerState, "x" | "y" | "z" | "h" | "r" | "k"> | null,
  parked: (o: string, k: string) => { x: number; y: number; z: number; h: number; r: string } | null,
): { x: number; y: number; z: number; h: number; r: string; moving: boolean } | null {
  const driver = driverOf(cars, ride.o, ride.k);
  if (driver && driver !== ride.o) {
    const p = poseOf(driver);
    if (p && p.r !== "foot") return { x: p.x, y: p.y, z: p.z, h: p.h, r: p.r, moving: true };
  }
  const owner = poseOf(ride.o);
  if (owner && owner.k === ride.k && owner.r !== "foot") return { x: owner.x, y: owner.y, z: owner.z, h: owner.h, r: owner.r, moving: true };
  const p = parked(ride.o, ride.k);
  return p ? { ...p, moving: false } : null;
}

/** A point in a ride's frame (x across, z along) out in the world. */
export function toWorld(pose: { x: number; y: number; z: number; h: number }, local: { x: number; y: number; z: number }) {
  const c = Math.cos(pose.h),
    s = Math.sin(pose.h);
  return { x: pose.x + local.x * c + local.z * s, y: pose.y + local.y, z: pose.z - local.x * s + local.z * c };
}

/** Beside a ride's driver door (where you stand after getting out). */
export function besideRide(pose: { x: number; y: number; z: number; h: number }, halfWidth: number) {
  return toWorld(pose, { x: halfWidth + 1.1, y: 0, z: 0 });
}

/**
 * Other players' rides as fleet rides of yours would look (for the door,
 * trunk and seat prompts): their parked rides and the rides they are on.
 * A ride you drive yourself is in your own fleet already, so it is left out.
 */
export function remoteCarFleet(
  fleets: Record<string, FleetEntry[]>,
  poses: Record<string, Pick<PlayerState, "x" | "y" | "z" | "h" | "r" | "p" | "k" | "m">>,
  cars: SeatMaps,
  me: string | null,
  skip: Record<string, true> = {},
): Record<string, FleetVehicle> {
  const out: Record<string, FleetVehicle> = {};
  const add = (o: string, k: string, r: string, p: string, m: string | undefined, at: { x: number; y: number; z: number; h: number }) => {
    if (o === me || skip[o]) return;
    const driver = driverOf(cars, o, k);
    if (driver === me && me !== null) return;
    const id = remoteRideId(o, k);
    out[id] = asFleetVehicle(id, { k, r, p, ...(m ? { m } : {}), x: at.x, y: at.y, z: at.z, h: at.h });
  };
  for (const [o, list] of Object.entries(fleets))
    for (const e of list) if (!lentOut(cars, o, e.k)) add(o, e.k, e.r, e.p, e.m, e);
  for (const [id, p] of Object.entries(poses)) {
    if (p.r === "foot") continue;
    // The owner on their own ride, or a friend driving someone's.
    if (p.k) add(id, p.k, p.r, p.p, p.m, p);
    for (const [key, seats] of Object.entries(cars))
      if (seats[DRIVER_SEAT] === id && !key.startsWith(`${id}:`)) {
        const cut = key.indexOf(":");
        add(key.slice(0, cut), key.slice(cut + 1), p.r, p.p, p.m, p);
      }
  }
  return out;
}

/** A shared ride in the shape the game's own models and prompts take. Nothing of the owner's save. */
export function asFleetVehicle(id: string, e: FleetEntry): FleetVehicle {
  return {
    id, type: e.r, position: { x: e.x, y: e.y, z: e.z }, heading: e.h, paint: e.p, speedUpgrade: 0, mud: 0,
    cargo: [], hitch: null, parked: true, purchasePrice: 0, capacity: 0, cornLoad: 0, parts: [], logLoad: 0,
    rackChainsaw: false, damage: 0, wear: 0, hours: 0, grainLoad: 0, grainType: null, ...(e.m ? { model: e.m } : {}),
  };
}
