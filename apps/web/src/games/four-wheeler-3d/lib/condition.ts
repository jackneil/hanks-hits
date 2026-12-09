/**
 * Machine condition, Farming Simulator style: every ride collects operating
 * hours, damage (it gets a little slower and weaker) and paint wear (it looks
 * dull). The Workshop in the Customization shop fixes both for a price.
 *
 * Pure functions only, so the rates and prices can be pinned by tests.
 * Forgiving on purpose: damage slows a ride down but never stops it.
 */

import { isCamoPaint } from "./armyCamo";
import type { FleetVehicle } from "./adventureTypes";
import { farmModelPrice, resalePrice } from "./catalog";
import { implementSpec } from "./implements";
import { GAME_HOURS_PER_REAL_SECOND } from "./dayNight";

export type Condition = { damage: number; wear: number; hours: number };
export type ConditionInputs = {
  /** Real seconds since the last accrual. */
  dt: number;
  /** Ride speed, meters per second (either direction). */
  speed: number;
  /** A field tool is hitched, or a combine is harvesting a field. */
  working: boolean;
  /** Off the county roads (fields, grass, trails). */
  offroad: boolean;
  /** How muddy the ride is, 0..1. */
  mud: number;
};

/** A ride sitting still (or creeping) is not wearing anything out. */
export const MOVING_SPEED = 0.5;
/** Full damage after about six real hours of plain road driving. */
export const DAMAGE_PER_SECOND = 1 / (6 * 3600);
export const WORKING_DAMAGE_FACTOR = 5;
export const OFFROAD_DAMAGE_FACTOR = 2;
/** Paint fades a bit faster than the machine wears, and mud scrubs it more. */
export const WEAR_FACTOR = 1.5;
/** The saved hour meter stops here so a save stays bounded. */
export const MAX_HOURS = 1_000_000;
/** Below this much damage or wear a ride counts as like new. */
export const LIKE_NEW = 0.02;

const unit = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

/** The farm tools that count as field work when hitched (see the design doc). */
const FIELD_IMPLEMENTS = new Set([
  "cultivator",
  "farmplow",
  "seeder",
  "fertilizer",
  "roller",
  "mower",
]);
export function isFieldImplement(type: string | undefined): boolean {
  if (!type) return false;
  if (FIELD_IMPLEMENTS.has(type)) return true;
  // The FS25-store tools (lib/farmModels.ts) that work the ground.
  const work = implementSpec(type)?.work;
  return work === "cultivate" || work === "plow" || work === "sow" || work === "fertilize" || work === "roll";
}

/** Add one stretch of driving to a ride's condition. Never above 1. */
export function accrue(
  condition: Condition,
  { dt, speed, working, offroad, mud }: ConditionInputs,
): Condition {
  if (!(dt > 0) || !(Math.abs(speed) > MOVING_SPEED)) return condition;
  const damage =
    dt *
    DAMAGE_PER_SECOND *
    (working ? WORKING_DAMAGE_FACTOR : 1) *
    (offroad ? OFFROAD_DAMAGE_FACTOR : 1);
  return {
    damage: unit(condition.damage + damage),
    // A caked-on ride (mud 1) scrubs its paint twice as fast.
    wear: unit(condition.wear + damage * WEAR_FACTOR * (1 + unit(mud))),
    // The hour meter runs on game time: one real minute is one game hour.
    hours: Math.min(
      MAX_HOURS,
      condition.hours + dt * GAME_HOURS_PER_REAL_SECOND,
    ),
  };
}

/** Pending condition gained on the ride, added onto the saved ride. */
export function addCondition(base: Condition, gained: Condition): Condition {
  // `|| 0` so a ride saved before condition existed starts like new.
  return {
    damage: unit((base.damage || 0) + gained.damage),
    wear: unit((base.wear || 0) + gained.wear),
    hours: Math.min(MAX_HOURS, Math.max(0, (base.hours || 0) + gained.hours)),
  };
}

/** A worn ride is slower and pulls less, but it always keeps going. */
export function damageEffect(damage: number): {
  speedFactor: number;
  forceFactor: number;
} {
  const d = unit(damage);
  return { speedFactor: 1 - 0.25 * d, forceFactor: 1 - 0.3 * d };
}

/** Workshop price to fix all the damage. Free (and not needed) when like new. */
export function repairCost(
  vehicle: Pick<FleetVehicle, "damage" | "purchasePrice">,
): number {
  const d = unit(vehicle.damage);
  if (d <= LIKE_NEW) return 0;
  return Math.max(
    50,
    Math.round(d * Math.max(0, vehicle.purchasePrice) * 0.25),
  );
}

/** Workshop price for a fresh coat of the same color. */
export function repaintCost(
  vehicle: Pick<FleetVehicle, "wear" | "purchasePrice">,
): number {
  const w = unit(vehicle.wear);
  if (w <= LIKE_NEW) return 0;
  return Math.max(
    25,
    Math.round(w * Math.max(0, vehicle.purchasePrice) * 0.05),
  );
}

/** What a ride sells for: up to 40% less when wrecked, 10% less when faded. */
export function resaleValue(
  vehicle: Pick<FleetVehicle, "type" | "damage" | "wear"> & { model?: string },
): number {
  // A farm model (lib/farmModels.ts) is worth its own price, not its base ride's.
  const base = farmModelPrice(vehicle.type, vehicle.model) ?? resalePrice(vehicle.type);
  return Math.round(
    base * (1 - 0.4 * unit(vehicle.damage) - 0.1 * unit(vehicle.wear)),
  );
}

/** Condition and Paint, as the whole percent the Workshop shows (100 = new). */
export function conditionPercent(damage: number): number {
  return Math.round((1 - unit(damage)) * 100);
}

const DULL = [0x7a, 0x6e, 0x5d]; // a dusty grey-brown
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Paint faded toward dusty grey-brown, by up to 45% at full wear.
 *
 * Wear is rounded to 5% steps so the color only changes in visible steps,
 * not on every save (each change rebuilds the model's materials).
 */
export function wornPaint(hex: string, wear: number): string {
  const step = Math.round(unit(wear) * 20) / 20;
  // Camo is a pattern, not a color: it never fades into a different one.
  if (!step || !HEX.test(hex) || isCamoPaint(hex)) return hex;
  const t = 0.45 * step;
  const out = [1, 3, 5].map((at, i) => {
    const c = parseInt(hex.slice(at, at + 2), 16);
    return Math.round(c + (DULL[i] - c) * t)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${out.join("")}`;
}
