/**
 * The Fuel button at a Bucky's pump or charger (lib/buckys.ts, lib/fuel.ts).
 *
 * Hank's rule: park at the pump, get out of the car, and click Fuel. So the
 * button only shows on foot, standing at the pumps (or the chargers) beside
 * a ride you parked there. The wrong kind of ride still gets a button, so a
 * kid who taps it hears where to go instead of nothing happening.
 */
import { isVisitorRide } from "./borrowedRides";
import type { Interaction, TravelMode } from "./adventureSession";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { atCharger, atGasPump, BAY, BUCKYS_SITES, lotToWorld } from "./buckys";
import { FULL, fillPrice, fuelKindFor, fuelLevel, type FuelStop } from "./fuel";
import { isAirVehicle } from "./catalog";
import { isMilitaryType } from "./armyCatalog";
import { ARMY_BASE } from "./armyBase";
import { LANDMARKS, RUNWAY } from "./landmarks";
import { MARINA } from "./marina";
import { boardReach } from "./transport";

/** How close you stand to the ride you are fueling, in meters. */
export const FUEL_REACH = 8;

/**
 * Where aircraft and army rides fill up: a plane can't park at a Bucky's
 * pump, so the airport (runway, apron and helipads), the whole army base and
 * the Marina dock (the army patrol boat) sell gas too. Land there, hop out,
 * tap Fuel: the same $200 and the same rule as Bucky's. Boxes in world meters.
 */
export const FUEL_DEPOTS: readonly {
  id: string;
  label: string;
  /** Where the GPS points. */
  x: number;
  z: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}[] = [
  {
    id: "airport",
    label: "the airport",
    x: RUNWAY.x,
    z: RUNWAY.z,
    // The runway, the aprons north of it, and the big jets' aprons south of
    // it (lib/airport.ts BIG_JET_APRONS), with a little room around them.
    minX: RUNWAY.x - RUNWAY.length / 2 - 45,
    maxX: RUNWAY.x + RUNWAY.length / 2 + 30,
    minZ: RUNWAY.z - 140,
    maxZ: RUNWAY.z + 32,
  },
  {
    id: "helipads",
    label: "the airport helipads",
    x: LANDMARKS.helipad.x - 5,
    z: LANDMARKS.helipad.z,
    minX: LANDMARKS.helipad.x - 22,
    maxX: LANDMARKS.helipad.x + 8,
    minZ: LANDMARKS.helipad.z - 10,
    maxZ: LANDMARKS.helipad.z + 10,
  },
  {
    id: "army",
    label: "the army base",
    // The flight line along the north fence.
    x: ARMY_BASE.x + 45,
    z: ARMY_BASE.z - 105,
    minX: ARMY_BASE.x - ARMY_BASE.half,
    maxX: ARMY_BASE.x + ARMY_BASE.half,
    minZ: ARMY_BASE.z - ARMY_BASE.half,
    maxZ: ARMY_BASE.z + ARMY_BASE.half,
  },
  {
    id: "marina",
    label: "the Marina",
    x: MARINA.headX,
    z: MARINA.z,
    minX: MARINA.landX - 10,
    maxX: MARINA.tipX + 10,
    minZ: MARINA.z - MARINA.channelHalf,
    maxZ: MARINA.z + MARINA.channelHalf,
  },
];

/** True inside a fuel depot (the airport, the army base or the Marina). */
export function atFuelDepot(x: number, z: number): boolean {
  return FUEL_DEPOTS.some((d) => x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ);
}

/** The closest fuel depot, for the gauge's "Go get gas" button. */
export function nearestFuelDepot(x: number, z: number): (typeof FUEL_DEPOTS)[number] {
  return [...FUEL_DEPOTS].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
}

/** Aircraft and army rides fill up at a depot; everyday cars use Bucky's. */
export function usesFuelDepot(type: string): boolean {
  return isAirVehicle(type) || isMilitaryType(type);
}

/** The stop a point is at, if any. */
export function fuelStopAt(x: number, z: number): FuelStop | null {
  return atGasPump(x, z) ? "pump" : atCharger(x, z) ? "charger" : atFuelDepot(x, z) ? "depot" : null;
}

/** The ride parked at this stop nearest the kid, within reach. */
export function rideAtStop(
  a: AdventureProgress,
  p: { x: number; z: number },
  stop: FuelStop,
): FleetVehicle | null {
  let best: FleetVehicle | null = null,
    bestD = stop === "depot" ? Infinity : FUEL_REACH;
  for (const v of Object.values(a.fleet)) {
    if (fuelKindFor(v.type) === "none") continue;
    // A friend's ride you are driving: they fill it up (multiplayer).
    if (isVisitorRide(v.id)) continue;
    // A depot only serves aircraft and army rides that need gas (it never
    // turns the airport into a Bucky's for cars).
    if (stop === "depot" && (!usesFuelDepot(v.type) || fuelLevel(v) >= FULL - 0.5)) continue;
    if (fuelStopAt(v.position.x, v.position.z) !== stop) continue;
    const d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
    // A jet's middle is far inside its wings: reach it from where you can climb in.
    if (stop === "depot" && d > Math.max(FUEL_REACH, boardReach(v.type))) continue;
    if (d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

export function fuelInteraction(
  a: AdventureProgress,
  mode: TravelMode,
  p: { x: number; z: number },
): Interaction | null {
  if (mode !== "foot") return null;
  const stop = fuelStopAt(p.x, p.z);
  // A depot's Fuel is its own button (depotFuelOffer), so it never takes the
  // E / Use slot from "Get in": a kid who can't pay can still fly away.
  if (!stop || stop === "depot") return null;
  const ride = rideAtStop(a, p, stop);
  if (!ride) return null;
  const right = (fuelKindFor(ride.type) === "electric") === (stop === "charger");
  const word = stop === "charger" ? "⚡ Charge" : "⛽ Fuel";
  return {
    id: `${stop}:${ride.id}`,
    label: right ? `${word} ($${fillPrice(ride.type)})` : word,
    icon: stop === "charger" ? "⚡" : "⛽",
    kind: "fuel",
    distance: Math.hypot(ride.position.x - p.x, ride.position.z - p.z),
    ready: true,
  };
}

/**
 * The Fuel button at the airport, the army base or the Marina: on foot beside
 * an aircraft or army ride that needs gas. Its own button beside "Get in"
 * (components/hud/DepotFuelButton.tsx); tapping it starts the same fill-up as
 * a Bucky's pump.
 */
export function depotFuelOffer(
  a: AdventureProgress,
  mode: TravelMode,
  p: { x: number; z: number },
): { payload: string; label: string; rideId: string } | null {
  if (mode !== "foot" || fuelStopAt(p.x, p.z) !== "depot") return null;
  const ride = rideAtStop(a, p, "depot");
  if (!ride) return null;
  return { payload: `depot:${ride.id}`, label: `⛽ Fuel ($${fillPrice(ride.type)})`, rideId: ride.id };
}

/**
 * QA: an electric ride at the gas pumps got no hint at all. The electric
 * ride (yours, or the one you parked) standing at the pumps right now, if
 * any, so the HUD can say "This is an electric car!" and point to the chargers.
 */
export function electricAtPumps(
  a: AdventureProgress,
  mode: TravelMode,
  p: { x: number; z: number },
): FleetVehicle | null {
  if (fuelStopAt(p.x, p.z) !== "pump") return null;
  if (mode === "vehicle") {
    const v = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
    return v && fuelKindFor(v.type) === "electric" ? v : null;
  }
  if (mode !== "foot") return null;
  const v = rideAtStop(a, p, "pump");
  return v && fuelKindFor(v.type) === "electric" ? v : null;
}

/** The middle of the nearest charger bay (any Bucky's). */
export function nearestChargerBay(p: { x: number; z: number }): { x: number; z: number } {
  let best = { x: p.x, z: p.z },
    bestD = Infinity;
  for (const site of BUCKYS_SITES)
    for (const c of site.layout.chargers) {
      const bay = lotToWorld(c.x, c.z + c.facing * (0.4 + BAY.depth / 2), site);
      const d = Math.hypot(bay.x - p.x, bay.z - p.z);
      if (d < bestD) {
        bestD = d;
        best = bay;
      }
    }
  return best;
}
