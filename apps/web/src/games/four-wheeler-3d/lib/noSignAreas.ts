/**
 * Hank: "don't put the signs inside of the army base or inside of the town or
 * inside of the Mudfest ... not inside of any area. Just on the main roads."
 *
 * Every area the fork signs stay out of, in one place, built from each
 * area's own data. Signs go up only at forks on the roads out in the country
 * (and where a trail or park road leaves a main road), never in here.
 */

import { ARMY_BASE, ROBOT_BASE } from "./armyBase";
import { BUCKYS_SITES, buckysCorners } from "./buckys";
import { hubBounds, type Vec2 } from "./landmarks";
import { MUDFEST_CENTER, MUDFEST_HALF, MUDFEST_ROW_PADS } from "./mudfest";
import { MOUNTAIN, MOUNTAIN_SUMMIT_HALF } from "./roadNetwork";
import { stuntPads } from "./stuntRamp";
import { PARK } from "./stuntPark";

export type NoSignArea =
  | { id: string; kind: "rect"; minX: number; maxX: number; minZ: number; maxZ: number }
  | { id: string; kind: "circle"; x: number; z: number; r: number }
  | { id: string; kind: "polygon"; points: Vec2[] };

const square = (id: string, x: number, z: number, half: number): NoSignArea => ({
  id,
  kind: "rect",
  minX: x - half,
  maxX: x + half,
  minZ: z - half,
  maxZ: z + half,
});

let cache: NoSignArea[] | null = null;

/** Every area with no fork signs. */
export function noSignAreas(): NoSignArea[] {
  if (cache) return cache;
  cache = [
    // The town (the hub and its street grid, the farm yard, pens and airstrip).
    {
      id: "town",
      kind: "rect",
      minX: hubBounds.minX - 30,
      maxX: hubBounds.maxX + 30,
      minZ: hubBounds.minZ - 30,
      maxZ: hubBounds.maxZ + 30,
    },
    // Inside the army base fence (and its gate apron), and the Robot Army base.
    square("armyBase", ARMY_BASE.x, ARMY_BASE.z, ARMY_BASE.half + ARMY_BASE.skirt),
    square("robotBase", ROBOT_BASE.x, ROBOT_BASE.z, ROBOT_BASE.half + ROBOT_BASE.skirt),
    // The Mudfest park (trail, pits, campground) and the Mudfest Row lots.
    square("mudfest", MUDFEST_CENTER.x, MUDFEST_CENTER.z, MUDFEST_HALF + 10),
    ...MUDFEST_ROW_PADS.map((p, i) => square(`mudfestRow-${i}`, p.x, p.z, p.half + 6)),
    // Every Bucky's lot.
    ...BUCKYS_SITES.map((site, i) => ({
      id: `buckys-${i}`,
      kind: "polygon" as const,
      points: buckysCorners(4, site),
    })),
    // The stunt field.
    ...stuntPads().map((p, i) => square(`stunt-${i}`, p.x, p.z, p.half + 4)),
    // Hank's Stunt Park.
    { id: "stuntPark", kind: "rect" as const, minX: PARK.minX - 8, maxX: PARK.maxX + 8, minZ: PARK.minZ - 8, maxZ: PARK.maxZ + 8 },
    // The lookout on top of the mountain.
    { id: "summit", kind: "circle", x: MOUNTAIN.x, z: MOUNTAIN.z, r: MOUNTAIN_SUMMIT_HALF + 15 },
  ];
  return cache;
}

function inPolygon(x: number, z: number, pts: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i],
      b = pts[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** The area a point is in, or null out on the open road. */
export function noSignAreaAt(x: number, z: number): string | null {
  for (const a of noSignAreas()) {
    if (a.kind === "rect" && x > a.minX && x < a.maxX && z > a.minZ && z < a.maxZ) return a.id;
    if (a.kind === "circle" && Math.hypot(x - a.x, z - a.z) < a.r) return a.id;
    if (a.kind === "polygon" && inPolygon(x, z, a.points)) return a.id;
  }
  return null;
}
