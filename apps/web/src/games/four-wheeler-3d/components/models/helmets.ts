/**
 * Which helmet the rider puts on for each ride.
 *
 * Hank's rules: anything with no roof gets the helmet you would really wear
 * for it (a bicycle helmet on every bike, a motocross helmet on the
 * four-wheeler and the dirt bike), nothing in a side-by-side or anything
 * else with a roof or a cab, and no helmet at all on a ride that can't go
 * faster than 5 mph. On foot there is never a helmet.
 *
 * Pure: no React, no three.js, so the tests can check every ride.
 */

import { BIKES } from "../../lib/catalog";
import { gearProfile } from "../../lib/gears";
import { TRANSPORT_TUNING } from "../../lib/transport";
import { mphFromMs, VEHICLE_TUNING, type VehicleId } from "../../lib/vehicles";

/** "equestrian" is for the horse rider; helmetFor never picks it for a vehicle. */
export type HelmetKind = "bicycle" | "motocross" | "equestrian" | "none";

/** At or under this top speed (mph) nobody needs a helmet. */
export const HELMET_FREE_MPH = 5;

/** Pedal bikes and e-bikes: the store bikes plus the starter bike. */
const BICYCLES = new Set<string>(["bike", ...BIKES.map((b) => b[0])]);

/** Open rides you straddle with nothing over your head. */
const MOTOCROSS = new Set<string>(["atv", "moto"]);

/**
 * The fastest a ride can go before NOS or speed upgrades, in mph. Land
 * vehicles count their highest gear (HIGH); boats and aircraft have one top
 * speed. Unknown ids and walking return 0.
 */
export function rideTopSpeedMph(type: string): number {
  if (type === "foot") return 0;
  const land = VEHICLE_TUNING[type as VehicleId];
  if (land) return mphFromMs(gearProfile("high", land).maxSpeed);
  const craft = TRANSPORT_TUNING[type];
  return craft ? mphFromMs(craft.maxSpeed) : 0;
}

/**
 * The helmet for a ride. `topSpeedMph` defaults to the ride's real top speed
 * and is only passed by the tests, to prove the 5 mph rule.
 */
export function helmetFor(
  type: string,
  topSpeedMph: number = rideTopSpeedMph(type),
): HelmetKind {
  if (topSpeedMph <= HELMET_FREE_MPH) return "none";
  if (BICYCLES.has(type)) return "bicycle";
  if (MOTOCROSS.has(type)) return "motocross";
  // Side-by-side, cars, trucks, cabbed farm machines, boats and aircraft.
  return "none";
}
