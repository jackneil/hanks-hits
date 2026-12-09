/**
 * Every ride in the world is solid, and every one you can climb into works.
 *
 * Hank's words: "you should not be able to walk through anything or drive
 * through anything. In every single car, you should be able to get inside,
 * except for the ones at the dealership. Those just say how much they cost."
 *
 * This is the one shared helper for rides that stand in the world but are
 * not (yet) in your fleet: parked cars at the stunt ramp, cars in a lot, the
 * army base motor pool. Each place that draws one registers it here (or
 * draws it with components/SceneryRide.tsx, which does it for you). Walking
 * up to one offers "Get in ..." like your own rides; pressing it BORROWS the
 * ride: it joins the fleet under a `borrowed-` id, costs nothing, can never
 * be sold for money, and when you hop off it stays parked where you left it.
 * The place that drew it stops drawing its copy once it is borrowed.
 *
 * Dealer and store show rides are `display: true`: still solid, but they
 * only ever open their price card, never the driver's seat.
 */
import type { Interaction, TravelMode } from "./adventureSession";
import type { AdventurePosition, AdventureProgress, FleetVehicle } from "./adventureTypes";
import { defaultPaintFor } from "./paint";
import { rideLabel } from "./rideNames";
import { transportTuning } from "./transport";
import { tuningFor } from "./vehicles";
import { isAirVehicle, isWaterVehicle } from "./catalog";
import { militarySpec } from "./armyCatalog";

export type SceneryRide = {
  /** Stable, unique id for this placed ride ("stunt-tesla-red"). */
  id: string;
  /** The ride type (a lib/vehicles.ts, transport or army id). */
  type: string;
  paint?: string;
  parts?: string[];
  /** Where it stands: x, z and the ground height under it. */
  position: AdventurePosition;
  heading: number;
  /** A dealer or store show ride: solid, shows its price, never driven. */
  display?: boolean;
  /** Collider half size, for rides rideHalfExtents does not know (army types). */
  half?: [number, number, number];
};

import { BORROWED_PREFIX } from "./borrowedRides";
export { BORROWED_PREFIX, isBorrowedRide } from "./borrowedRides";
/** Prompt ids for a scenery ride start with this (see AdventureRuntime). */
export const SCENERY_PROMPT_PREFIX = "scenery:";
/** How close you must stand to climb in, like your own rides. */
export const SCENERY_BOARD_RANGE = 5.5;

export function borrowedFleetId(sceneryId: string): string {
  return `${BORROWED_PREFIX}${sceneryId}`;
}
/** Show rides at a dealer only show their price; everything else is a ride. */
export function canEnterSceneryRide(ride: Pick<SceneryRide, "display">): boolean {
  return !ride.display;
}
/** True once this scenery ride has been borrowed into the fleet. */
export function isSceneryRideBorrowed(
  adventure: Pick<AdventureProgress, "fleet">,
  sceneryId: string,
): boolean {
  return Object.hasOwn(adventure.fleet, borrowedFleetId(sceneryId));
}

/**
 * Borrow a scenery ride: a new fleet entry where it stands, worth $0 (so it
 * never changes your money). Display rides cannot be borrowed (null).
 * Borrowing twice just hands back the same ride.
 */
export function borrowSceneryRide(
  adventure: AdventureProgress,
  ride: SceneryRide,
): AdventureProgress | null {
  if (!canEnterSceneryRide(ride)) return null;
  const id = borrowedFleetId(ride.id);
  if (Object.hasOwn(adventure.fleet, id)) return adventure;
  const vehicle: FleetVehicle = {
    id,
    type: ride.type,
    position: { ...ride.position },
    heading: ride.heading,
    paint: ride.paint ?? defaultPaintFor(ride.type),
    speedUpgrade: 0,
    mud: 0,
    cargo: [],
    hitch: null,
    parked: true,
    purchasePrice: 0,
    capacity: 0,
    cornLoad: 0,
    parts: [...(ride.parts ?? [])],
    logLoad: 0,
    rackChainsaw: false,
    damage: 0,
    wear: 0,
    hours: 0,
    grainLoad: 0,
    grainType: null,
  };
  return { ...adventure, fleet: { ...adventure.fleet, [id]: vehicle } };
}

// --- The world's placed scenery rides --------------------------------------

const placed = new Map<string, SceneryRide>();
/** Called by whatever draws a scenery ride; returns the unregister call. */
export function registerSceneryRide(ride: SceneryRide): () => void {
  placed.set(ride.id, ride);
  return () => {
    if (placed.get(ride.id) === ride) placed.delete(ride.id);
  };
}
export function sceneryRide(id: string): SceneryRide | undefined {
  return placed.get(id);
}
export function placedSceneryRides(): SceneryRide[] {
  return [...placed.values()];
}

/**
 * The words on the button that climbs into a ride. Hank: "You should be able
 * to go to it and then click 'Get in Car,' and you can drive it."
 */
export function getInLabel(name: string): string {
  return `🚗 Get in ${name}`;
}

/** The "Get in ..." prompt for the nearest scenery ride you can climb into. */
export function sceneryRideInteraction(
  player: { x: number; z: number },
  adventure: Pick<AdventureProgress, "fleet">,
  mode: TravelMode,
  rides: SceneryRide[] = placedSceneryRides(),
): Interaction | null {
  if (mode !== "foot") return null;
  let best: { ride: SceneryRide; d: number } | null = null;
  for (const ride of rides) {
    if (!canEnterSceneryRide(ride) || isSceneryRideBorrowed(adventure, ride.id)) continue;
    const d = Math.hypot(player.x - ride.position.x, player.z - ride.position.z);
    const reach = SCENERY_BOARD_RANGE + (ride.half ?? rideHalfExtents(ride.type))[2] * 0.5;
    if (d <= reach && (!best || d < best.d)) best = { ride, d };
  }
  if (!best) return null;
  return {
    id: `${SCENERY_PROMPT_PREFIX}${best.ride.id}`,
    label: getInLabel(militarySpec(best.ride.type)?.label ?? rideLabel(best.ride.type)),
    icon: "↗",
    // The same kind as your own rides, so it ranks and fires the same way.
    kind: "vehicle",
    distance: best.d,
    ready: true,
  };
}

/**
 * Half size of the solid box for any ride, at its real size: [x, y, z] in
 * meters, centered `rideColliderCenterY` above the ground. Land rides use
 * their chassis (real dimensions, lib/vehicles.ts); boats their hull; for
 * aircraft only the fuselage is solid, so you can still walk under a wing.
 */
export function rideHalfExtents(type: string): [number, number, number] {
  if (isWaterVehicle(type)) {
    const t = transportTuning(type);
    return [t.width / 2, (t.deckHeight + 0.9) / 2, t.length / 2];
  }
  if (isAirVehicle(type)) {
    const t = transportTuning(type);
    // The real-size big jets: the G700's 2.6 m fuselage, the 737's 3.76 m,
    // as tall as their roofs (you still walk under the wings to the stairs).
    if (type === "jet") return [1.3, (t.deckHeight + 1.3) / 2, t.length / 2];
    if (type === "airliner") return [1.88, (t.deckHeight + 1.88) / 2, t.length / 2];
    const fuselage = type === "chopper" ? 2.4 : type === "heli" ? 1.8 : 1.7;
    return [fuselage / 2, 1.3, t.length / 2];
  }
  const c = tuningFor(type).chassis;
  return [c.width / 2, c.height / 2, c.length / 2];
}
