/**
 * THE TESLA STUNT RAMP: Hank's version of the Roadster reveal.
 *
 * Hank: "They have shown it going on a half circle, just driving on a half
 * circle that went up in the air, and then landing itself with the
 * thrusters." and "flying over every single Tesla car, high, high off the
 * ground".
 *
 * A paved run-up lane leads into a big half circle that curves up, goes
 * vertical and rolls over the top, so a Roadster with its suction fans on
 * drives up it and is upside down at the end. It flies off the end, the
 * thrusters flip it right side up, carry it over a row of parked Teslas and
 * set it down softly on the landing pad in a white cloud. Without fans,
 * rides just slide back down.
 *
 * Local meters: +z is the way you drive into the ramp, +y is up, the ramp
 * starts at z = 0. Pure numbers, so terrain, the GPS, the 3D ramp and the
 * tests all read one layout. The spot was searched for clear, open ground
 * off every road and away from every landmark (__tests__/stuntRamp.test.ts).
 */

/** The ramp's origin (where the curve leaves the ground) and its heading. */
export const STUNT_RAMP = { x: -505, z: -455, yaw: -Math.PI / 2 } as const;
/** The flat ground height of the whole stunt area (a terrain pad). */
export const STUNT_GROUND = 16;
/** The half circle: its radius, and the paved width of the track. */
export const LOOP_RADIUS = 12;
export const TRACK_WIDTH = 6;
/** The arc runs from the bottom (-90 deg) up and over past the top. */
export const ARC_FROM = -Math.PI / 2;
export const ARC_TO = (115 * Math.PI) / 180;

/** The run-up lane, the parked Teslas, the landing pad and the start, in local z. */
export const LANE = { fromZ: -42, toZ: 0 } as const;
export const PARKED_TESLAS_Z = -58;
export const PARKED_TESLAS_X = [-8, -4, 0, 4, 8] as const;
export const LANDING_PAD = { z: -100, radius: 11 } as const;
export const START = { x: 0, z: -38 } as const;

/** The whole stunt area in local meters (for the terrain pad and the tests). */
export const STUNT_AREA = { minX: -14, maxX: 14, minZ: -120, maxZ: 23 } as const;

export function stuntToWorld(lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(STUNT_RAMP.yaw),
    s = Math.sin(STUNT_RAMP.yaw);
  return { x: STUNT_RAMP.x + lx * c + lz * s, z: STUNT_RAMP.z - lx * s + lz * c };
}

export function worldToStunt(x: number, z: number): { x: number; z: number } {
  const c = Math.cos(STUNT_RAMP.yaw),
    s = Math.sin(STUNT_RAMP.yaw);
  const dx = x - STUNT_RAMP.x,
    dz = z - STUNT_RAMP.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/**
 * The track's center line. It does not start as a sharp circle: like a real
 * roller-coaster loop, the curve tightens gradually over the first meters
 * (a clothoid), so a fast car is not slammed into the ramp at the bottom.
 * Then it is a circle of LOOP_RADIUS up, over the top and past it.
 */
export const LEAD_IN = 14;
export type TrackPoint = { z: number; y: number; theta: number };
let track: TrackPoint[] | null = null;
export function trackPoints(): TrackPoint[] {
  if (track) return track;
  const ds = 0.25,
    end = ARC_TO + Math.PI / 2;
  const out: TrackPoint[] = [{ z: 0, y: 0, theta: 0 }];
  let z = 0,
    y = 0,
    theta = 0,
    s = 0;
  while (theta < end) {
    const k = Math.min(1, s / LEAD_IN) / LOOP_RADIUS;
    theta = Math.min(end, theta + k * ds);
    z += Math.cos(theta) * ds;
    y += Math.sin(theta) * ds;
    s += ds;
    out.push({ z, y, theta });
  }
  track = out;
  return out;
}

/** Where the track faces the way `phi` did on a plain circle (phi = -90 deg is the bottom). */
export function arcPoint(phi: number): { z: number; y: number } {
  const want = phi + Math.PI / 2;
  const pts = trackPoints();
  return pts.find((p) => p.theta >= want - 1e-9) ?? pts[pts.length - 1];
}

/** The very top of the curve, where the car hangs upside down. */
export const TOP_HEIGHT = Math.max(...trackPoints().map((p) => p.y));

/** One flat slab of the curved track, ready to be a box or a collider. */
export type ArcSlab = {
  /** Center in local meters (y up). */
  z: number;
  y: number;
  /** Rotation about the local x axis: the slab's top faces the circle's middle. */
  tilt: number;
  /** Length along the track. */
  length: number;
};

export const SLAB_THICKNESS = 0.4;

/** The track as short slabs, bottom to end. */
export function arcSlabs(step = 0.9): ArcSlab[] {
  const pts = trackPoints();
  const every = Math.max(1, Math.round(step / 0.25));
  const out: ArcSlab[] = [];
  for (let i = 0; i + every < pts.length; i += every) {
    const a = pts[i],
      b = pts[i + every];
    const theta = (a.theta + b.theta) / 2;
    const len = Math.hypot(b.z - a.z, b.y - a.y);
    // The slab hangs under the surface: push it out from the middle of the loop.
    const nz = -Math.sin(theta),
      ny = Math.cos(theta);
    out.push({
      z: (a.z + b.z) / 2 - (nz * SLAB_THICKNESS) / 2,
      y: (a.y + b.y) / 2 - (ny * SLAB_THICKNESS) / 2,
      tilt: -theta,
      // A little overlap, so the wheels never find a gap between slabs.
      length: len * 1.1,
    });
  }
  return out;
}

const trackZ = trackPoints().map((p) => p.z);
/** The track's footprint along z. */
export const TRACK_MIN_Z = Math.min(...trackZ);
export const TRACK_MAX_Z = Math.max(...trackZ);

/** True over the ramp's footprint (where the curve stands). */
export function onStuntRamp(x: number, z: number, margin = 0): boolean {
  const p = worldToStunt(x, z);
  return (
    Math.abs(p.x) <= TRACK_WIDTH / 2 + margin &&
    p.z >= Math.min(0, TRACK_MIN_Z) - margin &&
    p.z <= TRACK_MAX_Z + margin
  );
}

/** True on the run-up lane or the curve: lined up to try the half circle. */
export function onStuntLane(x: number, z: number): boolean {
  const p = worldToStunt(x, z);
  return Math.abs(p.x) <= TRACK_WIDTH / 2 + 1.5 && p.z >= LANE.fromZ && p.z <= TRACK_MAX_Z;
}

/** True anywhere in the stunt area. */
export function inStuntArea(x: number, z: number, margin = 0): boolean {
  const p = worldToStunt(x, z);
  return (
    p.x >= STUNT_AREA.minX - margin &&
    p.x <= STUNT_AREA.maxX + margin &&
    p.z >= STUNT_AREA.minZ - margin &&
    p.z <= STUNT_AREA.maxZ + margin
  );
}

/** The landing pad's middle in world meters. */
export const LANDING_PAD_WORLD = stuntToWorld(0, LANDING_PAD.z);
/** Where the GPS takes you: the start of the run-up lane. */
export const STUNT_START_WORLD = stuntToWorld(START.x, START.z);

/** Flat squares the terrain levels for the stunt area (lib/terrain.ts). */
export function stuntPads(): { x: number; z: number; half: number }[] {
  const out: { x: number; z: number; half: number }[] = [];
  for (let lz = STUNT_AREA.minZ + 14; lz - 16 < STUNT_AREA.maxZ; lz += 26) out.push({ ...stuntToWorld(0, lz), half: 16 });
  return out;
}

/**
 * The top half of the curve is polished like glass: only suction fans hold
 * a car to it. Anything else up there (past about 60 degrees) loses its
 * speed on the slick surface and gets peeled off, so it slides and drops
 * back to the ground instead of looping. Returns the impulse.
 */
export function rampPeel(
  mass: number,
  up: { x: number; y: number; z: number },
  heightAboveGround: number,
  onRamp: boolean,
  fansOn: boolean,
  dt: number,
  vel: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
): { x: number; y: number; z: number } {
  if (fansOn || !onRamp || heightAboveGround < LOOP_RADIUS * 0.5 || up.y > 0.5)
    return { x: 0, y: 0, z: 0 };
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  // Off the surface, harder than the curve pushes back...
  const k = mass * ((speed * speed) / LOOP_RADIUS + 9.81) * 1.6 * dt;
  // ...and the slick glass bleeds the speed away, so it cannot fly round.
  const brake = mass * Math.min(1, 6 * dt);
  return {
    x: up.x * k - vel.x * brake,
    y: up.y * k - vel.y * brake,
    z: up.z * k - vel.z * brake,
  };
}

export const PEEL_HINT = "Only a Tesla Roadster with its suction fans on can hang on up there!";
