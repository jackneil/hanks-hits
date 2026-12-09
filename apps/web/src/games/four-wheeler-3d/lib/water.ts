/**
 * Wading, drowning and slippery ground.
 *
 * Two questions live here, and both are pure so the tests can ask them
 * without a browser:
 *
 *   1. How deep is the water under a point, and how deep may THIS ride go?
 *   2. How much slower and slipperier is the ground right now?
 *
 * The lake surface is y = 0, so the depth at a point is simply how far the
 * ground has been carved below zero. Only the lake holds water: puddles and
 * road dips elsewhere never drown an engine.
 */

import { create } from "zustand";
import type { AdventureProgress } from "./adventureTypes";
import { LAKE } from "./landmarks";
import { heightAt } from "./terrain";
import type { VehicleTuning } from "./vehicles";

/** The water surface. The lake bed is carved below it in lib/terrain.ts. */
export const WATER_LEVEL = 0;

/** A snorkel lifts the air intake this far, in meters. */
export const SNORKEL_LIFT = 1.2;

/** How deep the water is at a point, in meters. Dry ground is 0. */
export function waterDepthAt(x: number, z: number): number {
  if (Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r) return 0;
  return Math.max(0, WATER_LEVEL - heightAt(x, z));
}

export type WadeLimits = {
  /** Water this deep reaches the engine: warn the rider. */
  warn: number;
  /** Water this deep swallows the whole ride: the engine drowns. */
  stall: number;
};

/**
 * How deep this particular ride may wade.
 *
 * `warn` is roughly where the engine sits: a wheel's worth of height plus a
 * bit under half the body. `stall` is the top of the body with the suspension
 * hanging, plus a splash of margin, which is about where the rider's head goes
 * under too.
 */
export function wadeLimits(
  tuning: VehicleTuning,
  parts: readonly string[] = [],
): WadeLimits {
  // A snorkel moves the air intake up, so both marks move with it.
  const lift = parts.includes("snorkel") ? SNORKEL_LIFT : 0;
  return {
    warn: tuning.wheelRadius + tuning.chassis.height * 0.45 + lift,
    stall:
      tuning.wheelRadius +
      tuning.suspension.restLength +
      tuning.chassis.height +
      0.2 +
      lift,
  };
}

/**
 * Four-wheelers are light and sealed enough to fish back out, so they only
 * drown their engine and sit there waiting for a tow. Everything else sinks.
 */
export const FLOATERS: readonly string[] = ["atv", "utv"];

export function sinksInDeepWater(type: string): boolean {
  return !FLOATERS.includes(type);
}

/**
 * Take a sunk ride out of the world for good: out of the fleet, off the
 * active slot, off any hitch and out of every garage it was parked in.
 */
export function removeSunkVehicle(
  adventure: AdventureProgress,
  id: string,
): AdventureProgress {
  if (!adventure.fleet[id]) return adventure;
  const fleet: AdventureProgress["fleet"] = {};
  for (const [key, vehicle] of Object.entries(adventure.fleet)) {
    if (key === id) continue;
    fleet[key] = vehicle.hitch === id ? { ...vehicle, hitch: null } : vehicle;
  }
  return {
    ...adventure,
    fleet,
    activeVehicleId:
      adventure.activeVehicleId === id ? null : adventure.activeVehicleId,
    plots: Object.fromEntries(
      Object.entries(adventure.plots).map(([key, plot]) => [
        key,
        {
          ...plot,
          buildings: plot.buildings.map((building) => ({
            ...building,
            parkedVehicleIds: building.parkedVehicleIds.filter(
              (parked) => parked !== id,
            ),
          })),
        },
      ]),
    ),
  };
}

export type SurfaceConditions = {
  /** 0..1 blanket of snow on the ground. */
  snowLevel?: number;
  /** The current weather word from the store, e.g. "rainy". */
  weather?: string;
  /** Water depth under the ride, in meters. */
  waterDepth?: number;
};

export type SurfaceGrip = {
  /** Multiplies the engine push, so a slippery day is also a slower day. */
  speedFactor: number;
  /** Multiplies tire grip, so the ride slides in corners. */
  gripFactor: number;
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How much the weather under the tires slows a ride down and lets it slide.
 * Deep water past the warn mark adds its own drag over in Vehicle.tsx; this
 * only covers what you can still drive through.
 */
export function surfaceGrip({
  snowLevel = 0,
  weather = "sunny",
  waterDepth = 0,
}: SurfaceConditions): SurfaceGrip {
  const snow = clamp01(snowLevel);
  // Packed snow and ice: down to 0.65x push and half the grip when it is deep.
  let speedFactor = 1 - 0.35 * snow;
  let gripFactor = 1 - 0.5 * snow;
  // Wet roads are slick but not slow.
  if (weather === "rainy") gripFactor *= 0.8;
  // Splashing through the shallows drags the wheels and washes out the grip.
  if (waterDepth > 0) {
    speedFactor *= 0.7;
    gripFactor *= 0.7;
  }
  return { speedFactor, gripFactor };
}

/**
 * The "⚠ Dangerous water level" badge. A tiny session flag on its own so the
 * HUD can watch it without the physics step touching the big game store.
 */
export const useWaterWarning = create<{ danger: boolean }>(() => ({
  danger: false,
}));

/** Set from the physics step a few times a second. Ignores repeats. */
export function setWaterWarning(danger: boolean): void {
  if (useWaterWarning.getState().danger !== danger)
    useWaterWarning.setState({ danger });
}
