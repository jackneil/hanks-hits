/**
 * Roadster Autopilot by air. Hank: "On the Tesla Roadster you will fly
 * there." Take off, climb to a safe height over every tree, building and
 * the mountain along the way, fly straight there, then come down softly on
 * a clear landing spot (never on a building, a tree or in the water).
 *
 * Battery: flying uses the Roadster's flight drain (fast for the regular
 * battery, the same as driving for the long-lasting one). If the trip would
 * take the battery under 15%, it flies to the nearest Bucky's instead, lands
 * there and drives into a charger.
 */
import { heightAt } from "./terrain";
import { nearestStation, type BuckysSite } from "./buckys";
import { arrivalSpot, AUTOPILOT_TRIGGER, type P } from "./autopilot";
import { roadsterBurnRate } from "./teslaRoadster";

/** Air above the highest ground on the way: taller than any tree or building. */
export const SAFE_CLEARANCE = 45;
/** Roughly how fast it cruises, m/s (lib/transport.ts tesla maxSpeed). */
export const CRUISE_SPEED = 70;
/** Where it starts slowing down to land, and the speed it lands below. */
export const SLOW_DOWN_AT = 160;
export const LAND_BELOW = 6;

/** How high to fly between two places: over the highest ground on the way. */
export function cruiseHeight(from: P, to: P): number {
  const len = Math.hypot(to.x - from.x, to.z - from.z);
  const n = Math.max(1, Math.ceil(len / 8));
  let top = -Infinity;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t,
      z = from.z + (to.z - from.z) * t;
    // Look a little to each side too, so a ridge next to the line counts.
    for (const [dx, dz] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]])
      top = Math.max(top, Math.max(0, heightAt(x + dx, z + dz)));
  }
  return Math.min(340, top + SAFE_CLEARANCE);
}

/** Battery (percent) a flight of this many meters uses. */
export function flightBattery(meters: number, longBattery: boolean): number {
  const seconds = meters / CRUISE_SPEED + 25; // plus take-off, climb and landing
  return seconds * roadsterBurnRate({ flying: true }, longBattery);
}

export type FlightPlan = {
  /** Where it lands. */
  spot: P;
  cruiseY: number;
  /** Going to charge first (the trip would empty the battery too far). */
  divert: boolean;
  site: BuckysSite;
  label: string;
};

/** Plan a flight; diverts to Bucky's if the battery would drop under 15% on the way. */
export function planFlight(from: P, goal: P, label: string, battery: number, longBattery: boolean): FlightPlan {
  const meters = Math.hypot(goal.x - from.x, goal.z - from.z);
  const site = nearestStation(from.x, from.z);
  if (battery - flightBattery(meters, longBattery) < AUTOPILOT_TRIGGER) {
    // Land in the station's parking lot, then drive into a charger.
    const lot = arrivalSpot({ x: site.x, z: site.z }, site);
    return { spot: lot, cruiseY: cruiseHeight(from, lot), divert: true, site, label: site.label };
  }
  const spot = arrivalSpot(goal, site);
  return { spot, cruiseY: cruiseHeight(from, spot), divert: false, site, label };
}

export type FlightState = { x: number; y: number; z: number; heading: number; speed: number };

/**
 * One frame of flying: the stick and the climb. `land` turns true over the
 * landing spot once it has slowed down; the Roadster's own soft landing
 * (components/Transport.tsx) brings it straight down from there.
 */
export function flightStep(s: FlightState, plan: FlightPlan): { throttle: number; steer: number; climb: number; land: boolean } {
  const dx = plan.spot.x - s.x,
    dz = plan.spot.z - s.z;
  const d = Math.hypot(dx, dz);
  const want = Math.atan2(dx, dz);
  const turn = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
  // steer +1 turns right (heading goes down), like the keys.
  const steer = Math.max(-1, Math.min(1, -turn * 2));
  const low = s.y < plan.cruiseY - 6;
  // Climb first, then fly; near the spot, ease off so it stops right over it.
  const climb = d < 12 ? 0 : s.y < plan.cruiseY - 1 ? 1 : s.y > plan.cruiseY + 3 ? -0.4 : 0;
  let throttle = low ? 0.15 : 1;
  if (d < SLOW_DOWN_AT) throttle = Math.min(throttle, Math.max(0, (d - 8) / SLOW_DOWN_AT));
  if (Math.abs(turn) > 0.8) throttle = Math.min(throttle, 0.3);
  const land = d < 12 && Math.abs(s.speed) < LAND_BELOW;
  return { throttle, steer: d < 12 ? 0 : steer, climb, land };
}
