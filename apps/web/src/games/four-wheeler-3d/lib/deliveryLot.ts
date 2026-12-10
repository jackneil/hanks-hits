/**
 * Where a bought ride is parked: the first clear spot on a lot of rows next
 * to the store, sized for that ride, so a second (or sixth) purchase never
 * lands inside the first one or inside a building.
 *
 * Every land store, the farm dealer and the delivery truck use this through
 * lib/economy.ts. RV Town (campsites), the army garage (slots), the airport
 * (pads) and the Marina (slips) keep their own spots.
 */
import { isAirVehicle, isTrailer, isWaterVehicle } from "./catalog";
import { implementSpec } from "./implements";
import { RV_TRAILER_SPECS } from "./rvTownData";
import { transportTuning } from "./transport";
import { tuningFor } from "./vehicles";
import { PLAY_LOCATIONS, trailerLength } from "./activities";
import type { FleetVehicle } from "./adventureTypes";

/**
 * The town's solids (buildings, doorways, displays). lib/storeDisplays.ts
 * hands them over when it loads, so this file (and lib/economy.ts) never
 * has to import the building list itself.
 */
let solidsSource: () => readonly Box[] = () => [];
export function setParkingSolids(source: () => readonly Box[]) {
  solidsSource = source;
}
/** The yard toys (bounce house, trampoline, slide...): about 8 m across each. */
const PLAY_BOXES: readonly Box[] = PLAY_LOCATIONS.map((p) => ({ x: p.x, z: p.z, halfX: 4, halfZ: 4 }));
export function parkingSolidsNow(): readonly Box[] {
  return [...solidsSource(), ...PLAY_BOXES];
}

/**
 * Multiplayer: the other players' rides (driven and parked) and the players
 * on foot near you, as boxes. The multiplayer layer hands them over; alone it
 * is empty. Every spot a bought ride is put in (the lot here, the airport,
 * the Marina, RV Town, the army garage) stays clear of them too, so two
 * players buying at the same store never get their rides stacked.
 */
let remoteSource: () => readonly Box[] = () => [];
export function setRemoteOccupied(source: () => readonly Box[]) {
  remoteSource = source;
}
export function remoteOccupiedNow(): readonly Box[] {
  try {
    return remoteSource();
  } catch {
    return [];
  }
}
/** The same, as points (spot pickers that check a center against a slot). */
export const remoteSpotsNow = () => remoteOccupiedNow().map((b) => ({ x: b.x, z: b.z, halfX: b.halfX, halfZ: b.halfZ }));

/** Clear ground kept between two parked rides, meters. */
export const LOT_GAP = 1;

export type Box = { x: number; z: number; halfX: number; halfZ: number };

/** Half width (x) and half length (z) of a ride facing heading 0, meters. */
export function rideFootprint(type: string, capacity = 0): { halfX: number; halfZ: number } {
  const rv = RV_TRAILER_SPECS[type];
  if (rv) return { halfX: rv.width / 2, halfZ: rv.length / 2 };
  const tool = implementSpec(type);
  if (tool)
    return {
      halfX: Math.max(2.6, tool.workWidth) / 2,
      halfZ: trailerLength({ type, capacity } as FleetVehicle) / 2 + 0.6,
    };
  if (isTrailer(type))
    return { halfX: 1.3, halfZ: trailerLength({ type, capacity } as FleetVehicle) / 2 + 0.6 };
  if (isWaterVehicle(type) || isAirVehicle(type)) {
    const t = transportTuning(type);
    return { halfX: t.width / 2, halfZ: t.length / 2 };
  }
  const c = tuningFor(type).chassis;
  return { halfX: c.width / 2, halfZ: c.length / 2 };
}

/** The flat box a parked ride covers, turned to its heading. */
export function rideBox(v: Pick<FleetVehicle, "type" | "position" | "heading"> & { capacity?: number }): Box {
  const f = rideFootprint(v.type, v.capacity ?? 0);
  const c = Math.abs(Math.cos(v.heading || 0)),
    s = Math.abs(Math.sin(v.heading || 0));
  return {
    x: v.position.x,
    z: v.position.z,
    halfX: f.halfX * c + f.halfZ * s,
    halfZ: f.halfX * s + f.halfZ * c,
  };
}

export function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return Math.abs(a.x - b.x) < a.halfX + b.halfX + gap && Math.abs(a.z - b.z) < a.halfZ + b.halfZ + gap;
}

/**
 * The first clear spot for a new ride (heading 0) on a lot that starts at
 * `origin`: rows of spots side by side, the nearest first, each row one
 * ride length further out. Clear means at least LOT_GAP from every parked
 * ride in the fleet, every other player's ride or person nearby
 * (multiplayer), and every solid (buildings, doorways, displays).
 */
export function lotSpot(
  fleet: readonly Pick<FleetVehicle, "type" | "position" | "heading" | "capacity">[],
  type: string,
  capacity: number,
  origin: { x: number; z: number },
  solids: readonly Box[] = [],
): { x: number; z: number } {
  const me = rideFootprint(type, capacity);
  const stepX = me.halfX * 2 + LOT_GAP,
    stepZ = me.halfZ * 2 + LOT_GAP;
  const taken = [
    ...fleet.filter((v) => Number.isFinite(v.position?.x) && Number.isFinite(v.position?.z)).map(rideBox),
    ...remoteOccupiedNow(),
  ];
  const clear = (x: number, z: number) => {
    const box = { x, z, ...me };
    return !taken.some((t) => boxesOverlap(box, t, LOT_GAP)) && !solids.some((s) => boxesOverlap(box, s, LOT_GAP));
  };
  for (let row = 0; row < 12; row++)
    for (let i = 0; i < 24; i++) {
      // 0, +1, -1, +2, -2 ... spots out to each side.
      const col = i % 2 ? (i + 1) / 2 : -i / 2;
      const x = origin.x + col * stepX,
        z = origin.z + row * stepZ;
      if (clear(x, z)) return { x, z };
    }
  return { x: origin.x, z: origin.z };
}
