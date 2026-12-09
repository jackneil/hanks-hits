/**
 * What the tires are standing on, and how much they can hold on to it.
 *
 * Real tires grip a paved road best, packed dirt a bit less, grass less again
 * and mud hardly at all. The numbers here are multipliers on each ride's own
 * tire grip (`VehicleTuning.frictionSlip`), so a sticky race car is still
 * stickier than a tractor on every surface.
 *
 * This file only READS the terrain: the road ribbons, the hub compound where
 * the roads are paved, the runway, the mud pits and the lake shore.
 */

import { inMud } from "./activities";
import { mudfestMuddy, onMudfestHill } from "./mudfest";
import { hubBounds, RUNWAY } from "./landmarks";
import { roadInfluence, surfaceAt } from "./terrain";
import { onMountain } from "./roadNetwork";
import { weatherLive } from "./weatherState";

export type DriveSurface =
  | "asphalt"
  | "dirt"
  | "grass"
  | "sand"
  | "mud"
  | "water";

export type SurfaceTraction = {
  /** Multiplies the tire grip at all four wheels. */
  grip: number;
  /**
   * Extra multiplier for the back tires only. Below 1 the tail can step out a
   * little in a hard corner, the way a loose surface really drives.
   */
  rearGrip: number;
  /** Multiplies the engine push (soft ground soaks some of it up). */
  push: number;
};

/**
 * The traction table. Relative to a dry paved road; real tire numbers run
 * about asphalt 0.9, packed dirt 0.65, wet grass 0.45, mud 0.3, and these are
 * squeezed closer together so the loose stuff stays fun for a kid.
 */
export const SURFACE_TRACTION: Record<DriveSurface, SurfaceTraction> = {
  asphalt: { grip: 1, rearGrip: 1, push: 1 },
  dirt: { grip: 0.85, rearGrip: 0.92, push: 1 },
  grass: { grip: 0.75, rearGrip: 0.92, push: 0.85 },
  sand: { grip: 0.65, rearGrip: 0.9, push: 0.8 },
  mud: { grip: 0.45, rearGrip: 0.85, push: 0.9 },
  // Shallow water: lib/water.ts already takes grip away for the splash, so
  // the ground under it counts as dirt here and is not punished twice.
  water: { grip: 0.85, rearGrip: 0.92, push: 1 },
};

/**
 * How far inside the hub a road counts as paved, in meters. The ground shader
 * fades from dirt to asphalt over the first 5 m, so halfway is 2.5 m.
 */
const HUB_PAVED_AT = 2.5;

/** True inside the paved runway strip. */
function onRunway(x: number, z: number): boolean {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.length / 2 &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.width / 2
  );
}

/**
 * The surface under one point. Matches what the ground shader paints: road
 * ribbons inside the hub are asphalt, out in the country they are dirt.
 */
export function driveSurfaceAt(x: number, z: number): DriveSurface {
  if (onRunway(x, z)) return "asphalt";
  const road = roadInfluence(x, z);
  if (road.t > 0.5) {
    // Hank's road kinds (lib/roadNetwork.ts). Paved stays paved in the rain;
    // dirt turns to mud for a day after rain; the mountain track is loose
    // and rutted all the time, so it climbs like mud.
    if (road.kind === "concrete" || road.kind === "asphalt") return "asphalt";
    if (road.kind === "mud") return "mud";
    if (onMountain(x, z) || weatherLive.roadsMuddy) return "mud";
    const insideHub = Math.min(
      x - hubBounds.minX,
      hubBounds.maxX - x,
      z - hubBounds.minZ,
      hubBounds.maxZ - z,
    );
    return insideHub >= HUB_PAVED_AT ? "asphalt" : "dirt";
  }
  if (inMud(x, z) || onMudfestHill(x, z) || mudfestMuddy(x, z)) return "mud";
  const base = surfaceAt(x, z);
  if (base === "sand" || base === "water") return base;
  // Snow is weather, handled by lib/water.ts, so the ground under it is grass.
  return base === "dirt" ? "dirt" : "grass";
}

/** The traction numbers for one surface. */
export function surfaceTraction(surface: DriveSurface): SurfaceTraction {
  return SURFACE_TRACTION[surface] ?? SURFACE_TRACTION.grass;
}
