/**
 * The Fuel button at a Bucky's pump or charger (lib/buckys.ts, lib/fuel.ts).
 *
 * Hank's rule: park at the pump, get out of the car, and click Fuel. So the
 * button only shows on foot, standing at the pumps (or the chargers) beside
 * a ride you parked there. The wrong kind of ride still gets a button, so a
 * kid who taps it hears where to go instead of nothing happening.
 */
import type { Interaction, TravelMode } from "./adventureSession";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { atCharger, atGasPump, BAY, BUCKYS_SITES, lotToWorld } from "./buckys";
import { fillPrice, fuelKindFor, type FuelStop } from "./fuel";

/** How close you stand to the ride you are fueling, in meters. */
export const FUEL_REACH = 8;

/** The stop a point is at, if any. */
export function fuelStopAt(x: number, z: number): FuelStop | null {
  return atGasPump(x, z) ? "pump" : atCharger(x, z) ? "charger" : null;
}

/** The ride parked at this stop nearest the kid, within reach. */
export function rideAtStop(
  a: AdventureProgress,
  p: { x: number; z: number },
  stop: FuelStop,
): FleetVehicle | null {
  let best: FleetVehicle | null = null,
    bestD = FUEL_REACH;
  for (const v of Object.values(a.fleet)) {
    if (fuelKindFor(v.type) === "none") continue;
    if (fuelStopAt(v.position.x, v.position.z) !== stop) continue;
    const d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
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
  if (!stop) return null;
  const ride = rideAtStop(a, p, stop);
  if (!ride) return null;
  const right = (fuelKindFor(ride.type) === "electric") === (stop === "charger");
  const word = stop === "pump" ? "⛽ Fuel" : "⚡ Charge";
  return {
    id: `${stop}:${ride.id}`,
    label: right ? `${word} ($${fillPrice(ride.type)})` : word,
    icon: stop === "pump" ? "⛽" : "⚡",
    kind: "fuel",
    distance: Math.hypot(ride.position.x - p.x, ride.position.z - p.z),
    ready: true,
  };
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
