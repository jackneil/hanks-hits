/**
 * How good a ride is in the mud: one number from 0 to 1, its "mud rating".
 *
 * Hank: "Make the monster truck be the best mudding one out of all of them."
 * The monster truck starts at the top (0.86). Mud Shop parts (lib/parts.ts)
 * push any other truck up toward it: big tires and flotation most, then
 * lift, lockers, portal axles, low gears and mud tread. A fully built truck
 * gets close (MUD_RATING_CAP) but never quite catches the monster.
 *
 * The rating feeds three things (components/Vehicle.tsx, lib/activities.ts):
 * - the Mudfest hill: the monster (rated MONSTER_CLIMB or better) drives up
 *   it on stock tires, and Hank's rule lets any ride on mud or paddle tires
 *   climb it too, just slower (see `climbsHill` and `climbSpeedFor`);
 * - mud grip and mud speed everywhere;
 * - the deep pits: a high rating sinks less and only bogs down in the very
 *   middle, and only if it stops.
 */
import type { FleetVehicle } from "./adventureTypes";
import { hasPart, tireProfile, tireSize, fittedInSlot } from "./parts";

/** Mud rating each ride is born with. */
const BASE: Record<string, number> = {
  monster: 0.86,
  tractor: 0.42,
  utv: 0.32,
  atv: 0.32,
  truck: 0.28,
  semi: 0.22,
  firetruck: 0.22,
  rv: 0.12,
  moto: 0.2,
  muscle: 0.08,
  lambo: 0.05,
  racecar: 0.05,
};

/** Best a built-up non-monster ride can reach: close, but not the monster. */
export const MUD_RATING_CAP = 0.82;
/** Rating needed to drive up the Mudfest hill without the winch. */
export const MONSTER_CLIMB = 0.85;

const SIZE_BONUS: Record<number, number> = {
  33: 0.04,
  35: 0.07,
  37: 0.1,
  40: 0.14,
  44: 0.2,
  54: 0.26,
  66: 0.3,
};
const LIFT_BONUS: Record<string, number> = {
  "lift-2": 0.01,
  "lift-4": 0.02,
  "lift-6": 0.03,
  "lift-9": 0.05,
  "lift-12": 0.06,
  "lift-monster": 0.1,
  "susp-lifted": 0.03,
  "susp-long-travel": 0.03,
};

type Ride = Pick<FleetVehicle, "type" | "parts">;

/** This ride's mud rating, 0 (hopeless) to 1. */
export function mudRating(ride: Ride | null | undefined): number {
  if (!ride) return 0.3;
  let r = BASE[ride.type] ?? 0.15;
  const size = tireSize(ride);
  if (size) r += SIZE_BONUS[size.inches] ?? 0;
  const tread = tireProfile(ride).wheelTread;
  if (tread === "paddle") r += 0.08;
  else if (tread === "mud") r += 0.05;
  else if (tread === "street" || tread === "bare") r -= 0.1;
  r += LIFT_BONUS[fittedInSlot(ride, "suspension")] ?? 0;
  if (hasPart(ride, "lockers")) r += 0.06;
  if (hasPart(ride, "portal-axles")) r += 0.05;
  if (hasPart(ride, "low-gears")) r += 0.04;
  if (hasPart(ride, "snorkel")) r += 0.01;
  const cap = ride.type === "monster" ? 1 : MUD_RATING_CAP;
  return Math.max(0, Math.min(cap, r));
}

/**
 * Grip on slick wet clay, as a friction coefficient: about 0.12 for a car on
 * bald tires, up to about 0.64 for the monster truck on its huge paddles.
 */
export function clayFriction(rating: number): number {
  return 0.12 + 0.6 * rating;
}

/**
 * Can a ride with this rating drive up a slope this steep (rise over run)?
 * It needs more friction than the slope's grade. The Mudfest hill's steepest
 * face is about 0.62 (32 degrees): only MONSTER_CLIMB and up makes it.
 */
export function canClimb(rating: number, grade: number): boolean {
  return clayFriction(rating) >= Math.abs(grade);
}

/** Steepest grade of the Mudfest hill. */
export const HILL_STEEPEST = 0.625;

/** Can this rating drive up the whole Mudfest hill without the winch? */
export function canClimbHill(rating: number): boolean {
  return rating >= MONSTER_CLIMB && canClimb(rating, HILL_STEEPEST);
}

/** Mud or paddle tread fitted (from the shop or the Mud Shop). */
export function hasMudTires(ride: Ride | null | undefined): boolean {
  const tread = tireProfile(ride).wheelTread;
  return tread === "mud" || tread === "paddle";
}

/**
 * Hank: "The mud tires should make it better in the mud, and you should be
 * able to go up the mud hill." The monster climbs on its own rating; any
 * other ride climbs once it wears mud or paddle tires.
 */
export function climbsHill(ride: Ride | null | undefined): boolean {
  return canClimbHill(mudRating(ride)) || hasMudTires(ride);
}

/**
 * How fast a climber crawls up the face, m/s: the monster is quickest
 * (maxSpeed), a stock truck on mud tires about two-thirds of that.
 */
export function climbSpeedFor(rating: number, maxSpeed: number): number {
  const share = 0.5 + 0.5 * Math.min(1, rating / MONSTER_CLIMB);
  return maxSpeed * share;
}

/** Extra grip multiplier on mud ground: up to about 2x for the monster. */
export function mudGripBoost(rating: number): number {
  return 1 + 1.2 * rating;
}

/** Speed kept in a mud pit (beats the tire table when the rating is high). */
export function mudSpeedKept(rating: number, tireKept: number): number {
  return Math.max(tireKept, 0.45 + 0.55 * rating);
}

/** How much less a ride sinks in a pit (1 = full sink, 0.4 = monster). */
export function sinkFactor(rating: number): number {
  return 1 - 0.7 * rating;
}
