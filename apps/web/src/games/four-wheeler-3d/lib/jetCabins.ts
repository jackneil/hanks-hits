/**
 * Walk-in cabins for the big jets.
 *
 * Hank: "You should be able to go inside of the jet and just walk around
 * inside of it and be able to go to sleep in it. It should be about the same
 * size as a real jet." Both jets: the Gulfstream G700 business jet ("jet")
 * and the Boeing 737-800 airliner ("airliner").
 *
 * Each cabin is a room at INTERIOR_Y (components/HomeLife.tsx) built in real
 * meters (components/architecture/jetCabins.ts). The numbers below are the
 * real airplanes' (sources in design/games/four-wheeler-3d-jet-interiors.md),
 * so the tests can check the rooms against them.
 *
 * Room meters: the floor is y = 0, +Z toward the nose, +X toward the left
 * (door) side, the same as the outside model. Pure: no React, no Three.
 */
import type { AdventurePosition, AdventureProgress, FleetVehicle } from "./adventureTypes";
import type { TravelMode } from "./adventureSession";
import { heightAt } from "./terrain";
import { transportTuning } from "./transport";

export type CabinKind = "g700" | "airliner";

/** Something to do at a spot in the cabin: walk up and tap it (or press E). */
export type CabinStation = { id: string; label: string; x: number; z: number };

export type CabinSpec = {
  kind: CabinKind;
  /** The fleet type that has this cabin. */
  type: string;
  /** The real airplane's passenger cabin (meters), for the tests. */
  real: { length: number; width: number; height: number };
  /** The walkable room: the cabin from its back wall to the cockpit bulkhead, then the cockpit. */
  room: {
    halfX: number;
    /** Back wall. */
    back: number;
    /** The bulkhead between the cabin and the cockpit. */
    bulkhead: number;
    /** The front of the cockpit. */
    front: number;
    /** The cockpit is narrower than the cabin. */
    cockpitHalfX: number;
    ceiling: number;
  };
  stations: CabinStation[];
  /** Where you appear inside, right by the door, and which way you face. */
  spawn: { x: number; z: number; heading: number };
  /** The foot of the airstair outside, from the airplane's middle (its local x, z). */
  door: { x: number; z: number };
};

/** 1 foot in meters. */
const FT = 0.3048;

/**
 * Gulfstream G700: cabin 56 ft 11 in long, 8 ft 2 in wide, 6 ft 3 in tall.
 * Front to back: cockpit, galley at the door, club seats, divan, dining
 * table, the aft bedroom and the shower lav at the very back.
 */
export const G700_CABIN: CabinSpec = {
  kind: "g700",
  type: "jet",
  real: { length: (56 + 11 / 12) * FT, width: (8 + 2 / 12) * FT, height: (6 + 3 / 12) * FT },
  room: {
    halfX: ((8 + 2 / 12) * FT) / 2,
    back: -8.68,
    bulkhead: 8.67,
    front: 11.0,
    cockpitHalfX: 1.0,
    ceiling: (6 + 3 / 12) * FT,
  },
  stations: [
    { id: "home:exit", label: "Go outside", x: 0.75, z: 7.9 },
    { id: "jet:fly", label: "✈️ Fly", x: 0, z: 9.7 },
    { id: "home:eat", label: "Eat a meal · $100", x: 0.25, z: -1.5 },
    { id: "home:rest", label: "🛏️ Go to sleep", x: 0.75, z: -5.3 },
    { id: "home:closet", label: "Change your clothes", x: 0.7, z: -6.9 },
  ],
  spawn: { x: 0.35, z: 7.6, heading: Math.PI },
  // The airstair off the forward left door (components/models/jetBody.ts):
  // the door at z 10.55, the stairs 2.1 m out from the 1.3 m skin.
  door: { x: 1.3 + 2.1 + 0.7, z: 10.55 },
};

/** Airliner seat rows: 3-3 with an aisle, 32 in apart. */
export const AIRLINER_ROWS = 26;
export const AIRLINER_PITCH = 32 * 0.0254;
export const AIRLINER_FIRST_ROW = 10.4;
/** Seat centers across the cabin, left (door) side first. */
export const AIRLINER_SEAT_X = [1.52, 1.02, 0.52, -0.52, -1.02, -1.52] as const;
/** The z of one row's seat cushions (row 1 is at the front). */
export const airlinerRowZ = (row: number) => AIRLINER_FIRST_ROW - (row - 1) * AIRLINER_PITCH;

/**
 * Boeing 737-800: cabin 98 ft 3 in long, 11 ft 7 in wide (3.54 m trim to
 * trim), about 7 ft 2 in tall. Cockpit, forward galley and lav at the door,
 * 26 rows of 3-3 seats, the aft lavs and the aft galley.
 */
export const AIRLINER_CABIN: CabinSpec = {
  kind: "airliner",
  type: "airliner",
  real: { length: (98 + 3 / 12) * FT, width: 3.54, height: 2.2 },
  room: {
    halfX: 3.54 / 2,
    back: 13.5 - (98 + 3 / 12) * FT,
    bulkhead: 13.5,
    front: 16.0,
    cockpitHalfX: 1.3,
    ceiling: 2.2,
  },
  stations: [
    { id: "home:exit", label: "Go outside", x: 1.25, z: 11.9 },
    { id: "jet:fly", label: "✈️ Fly", x: 0, z: 14.5 },
    { id: "home:eat", label: "Eat a meal · $100", x: -0.6, z: 12.3 },
    // A nap in an aisle seat (6C).
    { id: "home:rest", label: "😴 Take a nap", x: 0, z: airlinerRowZ(6) },
  ],
  spawn: { x: 0.6, z: 11.9, heading: Math.PI },
  // The boarding stairs at the forward left door (components/models/airlinerBody.ts).
  door: { x: 1.88 + 3.4 + 0.7, z: 14.6 },
};

export const JET_CABINS: Record<CabinKind, CabinSpec> = {
  g700: G700_CABIN,
  airliner: AIRLINER_CABIN,
};

/** The cabin a fleet type has, if any. */
export function cabinForType(type: string): CabinSpec | undefined {
  return Object.values(JET_CABINS).find((c) => c.type === type);
}

/** The cabin of an interior kind ("g700", "airliner"), if it is one. */
export function cabinForKind(kind: string): CabinSpec | undefined {
  return Object.hasOwn(JET_CABINS, kind) ? JET_CABINS[kind as CabinKind] : undefined;
}

/** How close to a station you must stand to use it. */
export const STATION_REACH = 1.25;

/** The nearest station within reach, or null (then E means "Go outside"). */
export function cabinStationAt(kind: string, p: { x: number; z: number }): CabinStation | null {
  const cabin = cabinForKind(kind);
  if (!cabin) return null;
  return (
    cabin.stations
      .map((s) => ({ s, d: Math.hypot(p.x - s.x, p.z - s.z) }))
      .filter(({ d }) => d < STATION_REACH)
      .sort((a, b) => a.d - b.d)[0]?.s ?? null
  );
}

/** A point on the airplane (its local x, z) in world meters. Heading h rolls along (sin h, cos h). */
export function localToWorld(v: { position: { x: number; z: number }; heading: number }, x: number, z: number) {
  const c = Math.cos(v.heading),
    s = Math.sin(v.heading);
  return { x: v.position.x + x * c + z * s, z: v.position.z - x * s + z * c };
}

/** Where the airstair meets the ground, in world meters. */
export function doorFoot(v: Pick<FleetVehicle, "type" | "position" | "heading">) {
  const cabin = cabinForType(v.type);
  if (!cabin) return null;
  return localToWorld(v, cabin.door.x, cabin.door.z);
}

/** Close enough to the bottom of the stairs to go inside. */
export const DOOR_REACH = 3;
/** Above this (meters over its parked height) the airplane is not on the ground. */
const ON_GROUND = 1.0;

/** True when the airplane stands on the ground, not up in the air. */
export function onTheGround(v: Pick<FleetVehicle, "type" | "position">): boolean {
  const ground = Math.max(0, heightAt(v.position.x, v.position.z));
  return v.position.y <= ground + transportTuning(v.type).deckHeight + ON_GROUND;
}

/**
 * The jet whose door you are standing at, on foot, if any: only a parked
 * jet that stands on the ground (Hank: go inside when it's stopped).
 */
export function nearbyJetDoor(
  a: AdventureProgress,
  p: { x: number; z: number },
  mode: TravelMode,
): FleetVehicle | null {
  if (mode !== "foot") return null;
  let best: FleetVehicle | null = null,
    bestD = DOOR_REACH;
  for (const v of Object.values(a.fleet)) {
    const foot = cabinForType(v.type) ? doorFoot(v) : null;
    if (!foot || !v.parked || !onTheGround(v)) continue;
    const d = Math.hypot(foot.x - p.x, foot.z - p.z);
    if (d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

/** Sleeping aboard only works with the jet parked on the ground. */
export function canSleepAboard(v: Pick<FleetVehicle, "type" | "position" | "parked"> | undefined): boolean {
  return !!v && v.parked && onTheGround(v);
}

/** Where you stand after climbing out: at the bottom of the airstair. */
export function hopOutSpot(v: Pick<FleetVehicle, "type" | "position" | "heading">): AdventurePosition | null {
  const foot = doorFoot(v);
  return foot ? { x: foot.x, y: Math.max(0.1, heightAt(foot.x, foot.z)), z: foot.z } : null;
}
