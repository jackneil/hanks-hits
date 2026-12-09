/**
 * The gear shifter: HIGH, DRIVE, LOW, NEUTRAL and REVERSE.
 *
 * Hank wanted a real shifter on screen instead of one top speed for every
 * trip. Everything here is pure maths on a copy of the tuning and the
 * controls, so the tests can prove each gear does what the card says without
 * ever starting a physics world.
 */

import type { ControlValues } from "./controls";

export type Gear = "high" | "drive" | "low" | "neutral" | "reverse";

/** Every gear, in the order the cross on screen reads. */
export const GEARS: readonly Gear[] = [
  "high",
  "low",
  "drive",
  "neutral",
  "reverse",
];

/** Miles per hour to metres per second. The HUD works the other way round. */
export const MPH_TO_MS = 1 / 2.237;

/** HIGH adds this much to the top speed, in mph. */
export const HIGH_BONUS_MPH = 30;

/** LOW takes this much off the top speed, in mph. */
export const LOW_DROP_MPH = 15;

/** LOW never drops below a walking-pace crawl, in mph. */
export const LOW_FLOOR_MPH = 8;

/** LOW pushes this much harder, which is what makes it pull and climb. */
export const LOW_FORCE_FACTOR = 1.6;

export type GearProfile = {
  /** Top speed in this gear, in metres per second. */
  maxSpeed: number;
  /** What the engine force is multiplied by. Zero in NEUTRAL. */
  forceFactor: number;
  /** True when the gas pedal backs up instead of going forward. */
  reverseOnly: boolean;
  /** True when the engine sends nothing to the wheels and the ride rolls. */
  neutral: boolean;
};

/** What one gear does to a ride's top speed and push. */
export function gearProfile(
  gear: Gear,
  tuning: { maxSpeed: number },
): GearProfile {
  const base = {
    maxSpeed: tuning.maxSpeed,
    forceFactor: 1,
    reverseOnly: false,
    neutral: false,
  };
  switch (gear) {
    case "high":
      return {
        ...base,
        maxSpeed: tuning.maxSpeed + HIGH_BONUS_MPH * MPH_TO_MS,
      };
    case "low":
      return {
        ...base,
        maxSpeed: Math.max(
          LOW_FLOOR_MPH * MPH_TO_MS,
          tuning.maxSpeed - LOW_DROP_MPH * MPH_TO_MS,
        ),
        forceFactor: LOW_FORCE_FACTOR,
      };
    case "neutral":
      return { ...base, forceFactor: 0, neutral: true };
    case "reverse":
      return { ...base, reverseOnly: true };
    default:
      return base;
  }
}

/** The same tuning with this gear's top speed and push baked in. */
export function gearTuning<T extends { maxSpeed: number; engineForce: number }>(
  gear: Gear,
  tuning: T,
): T {
  if (gear === "drive") return tuning;
  const profile = gearProfile(gear, tuning);
  return {
    ...tuning,
    maxSpeed: profile.maxSpeed,
    engineForce: tuning.engineForce * profile.forceFactor,
  };
}

/**
 * The same controls, read the way this gear reads them.
 *
 * NEUTRAL throws the gas away, so the ride just rolls. REVERSE swaps the gas
 * around: the forward pedal backs up, and the back pedal becomes the brake,
 * which is what a kid expects once the stick says REVERSE. DRIVE is untouched,
 * so W still goes and S still reverses exactly as before.
 */
export function gearControls(
  gear: Gear,
  controls: ControlValues,
): ControlValues {
  if (gear === "neutral") return { ...controls, throttle: 0 };
  if (gear === "reverse") {
    return {
      ...controls,
      throttle: controls.throttle > 0 ? -controls.throttle : 0,
      brake: controls.throttle < 0 ? 1 : controls.brake,
    };
  }
  // HIGH and LOW only go forward (Hank's rule): pulling back on the stick
  // brakes instead of reversing. DRIVE keeps both directions.
  if (gear === "high" || gear === "low") {
    return {
      ...controls,
      throttle: Math.max(0, controls.throttle),
      brake: controls.throttle < 0 ? 1 : controls.brake,
    };
  }
  return controls;
}

/** What the shifter button says, and the little line underneath it. */
export const GEAR_LABELS: Record<Gear, { name: string; hint: string }> = {
  high: { name: "HIGH", hint: "Fastest" },
  low: { name: "LOW", hint: "Strongest" },
  drive: { name: "DRIVE", hint: "Normal" },
  neutral: { name: "NEUTRAL", hint: "Roll" },
  reverse: { name: "REVERSE", hint: "Back up" },
};
