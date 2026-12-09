/**
 * THE TESLA SPEED STRIP: a 1.8 km straight, flat asphalt drag strip, long
 * enough for the Tesla Roadster to wind all the way up to 250 mph (it gets
 * there in about 850 m) and still stop past the 1-mile marker.
 *
 * Hank: "Put the Tesla Roadster Speed Strip closer to all the jumps." Its
 * start line is at Hank's Stunt Park (lib/stuntPark.ts): the strip leaves
 * through the park's south fence and runs south-west across open ground off
 * every road, field and landmark (searched by a scan; __tests__/speedStrip.test.ts
 * checks it, including the train line and the wooden jump ramps). No clear
 * 2 km straight leaves the park, so it is 1.8 km instead of 2 km.
 *
 * Start lights at the line, a marker every quarter mile out to 1 mile, and
 * a run-off past the last one.
 *
 * Local meters: +z is the way you race and the strip's middle is (0, 0). Pure numbers, so the
 * terrain, the GPS, the 3D strip and the tests all read one layout.
 */

/** Where the strip begins, at the park's south fence, and which way it runs. */
export const STRIP_BEGIN = { x: -510, z: -637 } as const;
const STRIP_YAW = (228 * Math.PI) / 180;
/** Total length and the paved half width. */
export const STRIP_LENGTH = 1800;
/** The strip's middle in world meters, and the yaw that turns local +z to world. */
export const SPEED_STRIP = {
  x: STRIP_BEGIN.x + (Math.sin(STRIP_YAW) * STRIP_LENGTH) / 2,
  z: STRIP_BEGIN.z + (Math.cos(STRIP_YAW) * STRIP_LENGTH) / 2,
  yaw: STRIP_YAW,
} as const;
export const STRIP_HALF_WIDTH = 10;
/** Flat ground either side of the paving, and the blend back to the hills. */
export const STRIP_FLAT_HALF = 14;
export const STRIP_SKIRT = 18;
/** One level height for the whole strip: the stunt park's own level, so you drive straight on. */
export const STRIP_GROUND = 16;

/** The start line, in local z, and where the GPS drops you (just behind it). */
export const START_LINE_Z = -STRIP_LENGTH / 2 + 30;
export const STRIP_START = { x: 0, z: START_LINE_Z - 12 } as const;

export const METERS_PER_MILE = 1609.344;
/** Markers from the start line: 1/4, 1/2, 3/4 and 1 mile. */
export const MILE_MARKERS = [
  { label: "1/4 MILE", z: START_LINE_Z + METERS_PER_MILE / 4 },
  { label: "1/2 MILE", z: START_LINE_Z + METERS_PER_MILE / 2 },
  { label: "3/4 MILE", z: START_LINE_Z + (METERS_PER_MILE * 3) / 4 },
  { label: "1 MILE", z: START_LINE_Z + METERS_PER_MILE },
] as const;

export function stripToWorld(lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(SPEED_STRIP.yaw),
    s = Math.sin(SPEED_STRIP.yaw);
  return { x: SPEED_STRIP.x + lx * c + lz * s, z: SPEED_STRIP.z - lx * s + lz * c };
}

export function worldToStrip(x: number, z: number): { x: number; z: number } {
  const c = Math.cos(SPEED_STRIP.yaw),
    s = Math.sin(SPEED_STRIP.yaw);
  const dx = x - SPEED_STRIP.x,
    dz = z - SPEED_STRIP.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** True on the paved strip (with an optional margin). */
export function onSpeedStrip(x: number, z: number, margin = 0): boolean {
  const p = worldToStrip(x, z);
  return Math.abs(p.x) <= STRIP_HALF_WIDTH + margin && Math.abs(p.z) <= STRIP_LENGTH / 2 + margin;
}

/** The world heading of a ride lined up to race (radians, 0 = +z). */
export const STRIP_HEADING = SPEED_STRIP.yaw;
export const STRIP_START_WORLD = stripToWorld(STRIP_START.x, STRIP_START.z);

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * How much the terrain levels to STRIP_GROUND here, 0 to 1 (lib/terrain.ts):
 * fully flat over the paving and its shoulders, blending back over the skirt.
 * An oriented rectangle, so it costs one check instead of a hundred pads.
 */
export function stripLevel(x: number, z: number): number {
  const p = worldToStrip(x, z);
  const out = Math.max(Math.abs(p.x) - STRIP_FLAT_HALF, Math.abs(p.z) - (STRIP_LENGTH / 2 + 6), 0);
  if (out >= STRIP_SKIRT) return 0;
  return 1 - smooth(out / STRIP_SKIRT);
}

/**
 * The catch zone: from the 1-mile board to the end of the paving, a gravel
 * trap that slows any ride still going fast, so a 250 mph Roadster always
 * stops on the strip even if the kid never touches the brake (the strip is
 * 1.8 km, so there is less run-off than the old 2 km one).
 */
export const CATCH_ZONE_Z = MILE_MARKERS[3].z;
/** How hard the gravel slows you (m/s²), above this speed (m/s). */
export const CATCH_DECEL = 55;
export const CATCH_MIN_SPEED = 12;
export function catchZoneDecel(x: number, z: number, speed: number): number {
  if (speed <= CATCH_MIN_SPEED) return 0;
  const p = worldToStrip(x, z);
  if (Math.abs(p.x) > STRIP_FLAT_HALF + 4) return 0;
  return p.z >= CATCH_ZONE_Z && p.z <= STRIP_LENGTH / 2 + 60 ? CATCH_DECEL : 0;
}
