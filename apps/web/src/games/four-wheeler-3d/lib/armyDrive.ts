/**
 * How military rides move. Pure: no React, no Three, no physics engine.
 *
 * Tanks drive like heavy tracked vehicles: slow to get going, and they turn
 * in place (one track forward, one back). Wheeled army trucks steer like a
 * big truck. Turrets and the mortar sit still and only swing their guns.
 * Army helicopters, jets and the patrol boat fly and float with the game's
 * own aircraft and boat kernel (lib/transport.ts), using the tuning below.
 */

import type { ControlValues } from "./controls";
import { TRANSPORT_TUNING } from "./transport";
import { militarySpec, type ArmyClass } from "./armyCatalog";

/** Aircraft and boat tuning for the army fliers, added to the shared table. */
export const ARMY_TRANSPORT_TUNING = {
  "army-attackheli": { maxSpeed: 40, acceleration: 6, turnRate: 1.1, length: 14, width: 3, deckHeight: 1.3, helicopter: true },
  "army-transportheli": { maxSpeed: 34, acceleration: 4.5, turnRate: 0.8, length: 15, width: 3.8, deckHeight: 1.4, helicopter: true },
  "army-drone": { maxSpeed: 30, acceleration: 8, turnRate: 1.6, length: 3.2, width: 3.2, deckHeight: 0.4, helicopter: true },
  "army-fighterjet": { maxSpeed: 140, acceleration: 22, turnRate: 0.55, length: 15, width: 10, deckHeight: 1.6 },
  "army-attackjet": { maxSpeed: 110, acceleration: 16, turnRate: 0.5, length: 16, width: 17, deckHeight: 1.6 },
} as const;
Object.assign(TRANSPORT_TUNING, ARMY_TRANSPORT_TUNING);

/** The patrol boat floats with the speedboat rules, a bit faster. */
export const PATROL_BOAT_BASE = "boat";
export const PATROL_BOAT_BOOST = 9;

export type LandState = {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  pitch: number;
  roll: number;
  /** Track (or wheel) travel, for spinning wheels and rolling treads. */
  travel: number;
};

export type LandTune = {
  maxSpeed: number;
  accel: number;
  /** Radians a second at full steer. */
  turnRate: number;
  tracked: boolean;
  length: number;
  width: number;
};

export function landTune(type: string): LandTune {
  const spec = militarySpec(type);
  const cls: ArmyClass = spec?.cls ?? "wheeled";
  const tracked = cls === "tracked";
  return {
    maxSpeed: spec?.speed ?? 15,
    accel: tracked ? 3.2 : 4.5,
    turnRate: tracked ? 0.85 : 0.7,
    tracked,
    length: spec?.length ?? 5,
    width: spec?.width ?? 2.5,
  };
}

/**
 * One step on land. Heading follows the game's rule: a ride moves along
 * (sin h, cos h), and steering right (steer > 0) lowers the heading.
 */
export function stepLand(
  s: LandState,
  t: LandTune,
  input: Pick<ControlValues, "throttle" | "steer" | "brake" | "handbrake">,
  dt: number,
  groundAt: (x: number, z: number) => number,
): { dx: number; dz: number } {
  const target =
    input.brake > 0 || input.handbrake
      ? 0
      : input.throttle * (input.throttle < 0 ? t.maxSpeed * 0.45 : t.maxSpeed);
  const rate = t.accel * (input.brake > 0 || input.handbrake ? 3 : target === 0 ? 1.2 : 1);
  s.speed += Math.max(-rate * dt, Math.min(rate * dt, target - s.speed));
  // Tracks turn in place at full rate and a little slower flat out; wheels
  // need to roll to turn, and reverse steers the other way like a real car.
  const turning = t.tracked
    ? 1 - 0.45 * Math.min(1, Math.abs(s.speed) / t.maxSpeed)
    : Math.min(1, Math.abs(s.speed) / 4) * Math.sign(s.speed || 1);
  s.heading -= input.steer * t.turnRate * turning * dt;
  s.heading = Math.atan2(Math.sin(s.heading), Math.cos(s.heading));
  const dx = Math.sin(s.heading) * s.speed * dt,
    dz = Math.cos(s.heading) * s.speed * dt;
  s.travel += s.speed * dt;
  return { dx, dz };
}

/** Sit the hull on the ground: height, nose pitch and side roll. */
export function settleOnGround(
  s: LandState,
  t: LandTune,
  groundAt: (x: number, z: number) => number,
  dt: number,
): void {
  const fx = Math.sin(s.heading),
    fz = Math.cos(s.heading);
  const half = t.length * 0.42,
    side = t.width * 0.42;
  const front = groundAt(s.x + fx * half, s.z + fz * half),
    back = groundAt(s.x - fx * half, s.z - fz * half),
    left = groundAt(s.x - fz * side, s.z + fx * side),
    right = groundAt(s.x + fz * side, s.z - fx * side);
  const ground = Math.max(groundAt(s.x, s.z), (front + back) / 2);
  const k = 1 - Math.exp(-10 * dt);
  s.y += (ground - s.y) * (s.y < ground ? 1 : k);
  s.pitch += (Math.atan2(back - front, half * 2) - s.pitch) * k;
  s.roll += (Math.atan2(left - right, side * 2) - s.roll) * k;
}

/** Turn a gun toward a world yaw at a top speed (radians a second). */
export function slewAngle(current: number, target: number, rate: number, dt: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  const step = Math.max(-rate * dt, Math.min(rate * dt, diff));
  return current + step;
}

/** How fast each kind of gun swings around. */
export function turretRate(type: string): number {
  const cls = militarySpec(type)?.cls;
  if (cls === "turret") return 2.6;
  if (type === "army-tank" || type === "army-artillery") return 1.1;
  return 1.8;
}
