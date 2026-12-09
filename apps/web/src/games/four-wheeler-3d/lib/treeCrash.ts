/**
 * Hit a tree too fast and you fly off.
 *
 * Hank's rule: crash a land ride into a tree faster than 15 mph and the tree
 * falls down, you fly off the ride, and you have to limp back to it. The
 * faster you hit it, the farther you fly and the slower you limp. The tree
 * always falls.
 *
 * Everything here is pure numbers, so the tests can pin the rule without a
 * browser. The scene (components/TreeCrash.tsx) and the walker
 * (components/Player.tsx) do the drawing and moving.
 */
import {
  isAirVehicle,
  isLandVehicle,
  isTrailer,
  isWaterVehicle,
} from "./catalog";
import type { TravelMode } from "./adventureSession";
import { helmetFor } from "../components/models/helmets";

/** The name on the physics body of the ride you are driving (Vehicle.tsx). */
export const PLAYER_RIDE_BODY = "player-ride";

/**
 * Only the ride you are driving can crash into a tree or break a rock. A wolf,
 * the dog or a parked ride bumping a tree near you is not your crash.
 */
export function isPlayerRideHit(otherBodyName: string | undefined): boolean {
  return otherBodyName === PLAYER_RIDE_BODY;
}

/** One mile per hour in meters per second. */
export const MPH = 0.44704;
/** Faster than this (15 mph) and a tree crash throws you off. */
export const CRASH_MIN_SPEED = 15 * MPH;
/** At this speed (45 mph) and above the throw and the limp are as big as they get. */
export const CRASH_FULL_SPEED = 45 * MPH;
/** How far you fly, in meters: a hop at 15 mph, a big flight at 45 mph. */
export const THROW_MIN = 3;
export const THROW_MAX = 15;
/** The shortest throw when a wall, a hill or deep water is in the way. */
export const THROW_SHORTEST = 1.2;
/** Stay this far short of anything solid the throw would hit. */
export const THROW_WALL_GAP = 0.8;
/** Limp speed as a share of a normal walk: 70% after a small crash, 35% after a big one. */
export const LIMP_LIGHT = 0.7;
export const LIMP_HEAVY = 0.35;
/** Nobody limps forever: the limp wears off after a minute. */
export const LIMP_MAX_SECONDS = 60;
/** You may land in water no deeper than this (about knee deep). */
export const LANDING_MAX_WATER = 0.3;

/** Rides you sit on that roll on the ground: no boats, planes, helicopters or trains. */
export function isLandRide(type: string): boolean {
  return (
    type !== "train" &&
    !isTrailer(type) &&
    !isAirVehicle(type) &&
    !isWaterVehicle(type) &&
    isLandVehicle(type)
  );
}

/**
 * Open rides have nothing over your head: the four-wheeler, the dirt bike and
 * every bicycle (the rides that get a helmet, components/models/helmets.ts).
 * Only these throw you off in a tree crash. Anything with a roof or a cab
 * (side-by-sides, cars, trucks, every tractor and combine) keeps you inside.
 */
export function isOpenRide(type: string): boolean {
  return isLandRide(type) && helmetFor(type, Infinity) !== "none";
}

/** Only a tree, hit by a land ride you are driving, faster than 15 mph. */
export function isTreeCrash(hit: {
  kind: string;
  mode: TravelMode;
  vehicleType: string | null | undefined;
  /** Speed just before contact, meters per second, either direction. */
  speed: number;
}): boolean {
  return (
    hit.kind === "tree" &&
    hit.mode === "vehicle" &&
    !!hit.vehicleType &&
    isLandRide(hit.vehicleType) &&
    Number.isFinite(hit.speed) &&
    Math.abs(hit.speed) > CRASH_MIN_SPEED
  );
}

/** How hard the crash was: 0 at 15 mph, 1 at 45 mph and above. */
export function crashSeverity(speed: number): number {
  const s = Math.abs(speed);
  if (!Number.isFinite(s)) return 0;
  return Math.min(
    1,
    Math.max(0, (s - CRASH_MIN_SPEED) / (CRASH_FULL_SPEED - CRASH_MIN_SPEED)),
  );
}

/** How far the crash throws you, before anything gets in the way. */
export function throwDistance(speed: number): number {
  return THROW_MIN + crashSeverity(speed) * (THROW_MAX - THROW_MIN);
}

/** Your limping walk speed as a share of a normal walk. */
export function limpFactor(speed: number): number {
  return LIMP_LIGHT - crashSeverity(speed) * (LIMP_LIGHT - LIMP_HEAVY);
}

export type Point = { x: number; y: number; z: number };

/**
 * Shorten a throw so you never land inside a wall, a hill or deep water.
 *
 * `blockedAt` is how far along the flight something solid stands (null when
 * the way is clear). `isWet` says whether a landing spot along the flight,
 * that many meters out, is too deep to stand in.
 */
export function safeThrowDistance(
  wanted: number,
  blockedAt: number | null,
  isWet: (distance: number) => boolean,
): number {
  let reach = Math.max(THROW_SHORTEST, wanted);
  if (blockedAt !== null && Number.isFinite(blockedAt))
    reach = Math.min(reach, blockedAt - THROW_WALL_GAP);
  reach = Math.max(THROW_SHORTEST, reach);
  // Step back half a meter at a time until the landing spot is dry enough.
  for (let d = reach; d > THROW_SHORTEST; d -= 0.5) if (!isWet(d)) return d;
  return THROW_SHORTEST;
}

/** The flight: a little hop for a small crash, a big arc for a big one. */
export type ThrowArc = {
  from: Point;
  to: Point;
  /** Seconds in the air. */
  duration: number;
  /** How far above the straight line between take-off and landing the arc peaks. */
  height: number;
};

export function throwArc(from: Point, to: Point): ThrowArc {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  return {
    from,
    to,
    duration: 0.55 + distance * 0.045,
    height: 1 + distance * 0.13,
  };
}

/** Where you are `t` seconds into the flight, and how far through your tumble. */
export function arcPoint(
  arc: ThrowArc,
  t: number,
): Point & { u: number; done: boolean } {
  const u = Math.min(1, Math.max(0, arc.duration > 0 ? t / arc.duration : 1));
  // Flying out fast and slowing a little, the way a thrown thing looks.
  const along = 1 - (1 - u) * (1 - u) * 0.35 - (1 - u) * 0.65;
  return {
    x: arc.from.x + (arc.to.x - arc.from.x) * along,
    y:
      arc.from.y +
      (arc.to.y - arc.from.y) * u +
      4 * arc.height * u * (1 - u),
    z: arc.from.z + (arc.to.z - arc.from.z) * along,
    u,
    done: u >= 1,
  };
}

/** Ride modes: climbing onto any of these ends the limp. */
const RIDING: readonly TravelMode[] = [
  "vehicle",
  "boat",
  "aircraft",
  "train",
  "mount",
];

export type Limp = { factor: number; elapsed: number };

/** One step of limping. Null means the limp is over. */
export function stepLimp(
  limp: Limp | null,
  dt: number,
  mode: TravelMode,
): Limp | null {
  if (!limp || RIDING.includes(mode)) return null;
  const elapsed = limp.elapsed + Math.max(0, dt);
  return elapsed >= LIMP_MAX_SECONDS ? null : { ...limp, elapsed };
}

/** How far the limp is through one full two-step cycle, per meter walked. */
export const LIMP_CYCLES_PER_METER = 0.75;

/** One frame of the limp: leg and arm swings (radians), body dip (m), lean (radians). */
export type LimpPose = {
  goodLeg: number;
  hurtLeg: number;
  goodArm: number;
  hurtArm: number;
  dip: number;
  /** Sideways lean; positive leans toward the good leg. */
  lean: number;
  /** The stiff hurt leg swings out to the side instead of bending through. */
  hurtLegOut: number;
  pitch: number;
};

/**
 * The limp at `cycle` (any number; only its fraction counts) for a crash of
 * `severity` 0..1, while moving at `moving` 0..1 of a normal stride.
 *
 * The hurt leg barely swings and is stepped on only briefly: the good-leg
 * half of the cycle lasts longer, the hurt-leg half is short and quick, and
 * on that quick hurt step the body dips and leans over toward the good side.
 * The hand on the hurt side rests on the thigh; the other arm swings for
 * balance. A harder crash makes all of it bigger.
 */
export function limpPose(
  cycle: number,
  severity: number,
  moving: number,
): LimpPose {
  const sev = Math.min(1, Math.max(0, severity)),
    move = Math.min(1, Math.max(0, moving));
  const u = cycle - Math.floor(cycle);
  // Share of the cycle spent standing on the good leg: 60% up to 78%.
  const good = 0.6 + 0.18 * sev;
  // Warp time so each half of the cycle is one half of a sine wave.
  const w = u < good ? (u / good) * 0.5 : 0.5 + ((u - good) / (1 - good)) * 0.5;
  const swing = Math.sin(w * Math.PI * 2);
  // On the hurt step (second half) the body sinks and tips to the good side.
  const hurtStep = w >= 0.5 ? Math.sin((w - 0.5) * 2 * Math.PI) : 0;
  return {
    goodLeg: 0.55 * swing * move,
    hurtLeg: -(0.32 - 0.2 * sev) * swing * move,
    goodArm: -0.45 * swing * move,
    // Hand on the sore thigh: arm a little forward, steady.
    hurtArm: -0.3 - 0.05 * swing * move,
    dip: (0.06 + 0.08 * sev) * hurtStep * move,
    lean: (0.03 + (0.14 + 0.16 * sev) * hurtStep) * move,
    hurtLegOut: (0.06 + 0.08 * sev) * Math.max(0, -swing) * move,
    pitch: (0.06 + 0.06 * sev) * move,
  };
}

/** Auto-walk stops this close to the ride's door, in meters. */
export const AUTO_WALK_ARRIVE = 1.5;
/** ...or this close to the middle of the ride, from any side. */
export const AUTO_WALK_BESIDE = 2.6;

/** Where the rider climbs on: beside the ride, the side hopping off uses. */
export function rideDoor(ride: {
  position: { x: number; z: number };
  heading: number;
}): { x: number; z: number } {
  return {
    x: ride.position.x + Math.cos(ride.heading) * 1.4,
    z: ride.position.z - Math.sin(ride.heading) * 1.4,
  };
}

/**
 * Stick inputs that walk you toward `target`: turn to face it, walk on once
 * roughly facing it. `stuck` seconds without progress swing the path off to
 * one side so the walker slides round whatever is in the way.
 */
export function autoWalkInput(
  at: { x: number; z: number },
  heading: number,
  target: { x: number; z: number },
  stuck = 0,
  /** The ride itself: standing right beside it counts as there, either side. */
  ride?: { x: number; z: number },
): { steer: number; throttle: number; arrived: boolean } {
  const dx = target.x - at.x,
    dz = target.z - at.z;
  const away = Math.hypot(dx, dz);
  // Close enough, or pressed up against the ride (or a log) right beside it.
  if (
    away <= AUTO_WALK_ARRIVE ||
    (ride && Math.hypot(ride.x - at.x, ride.z - at.z) <= AUTO_WALK_BESIDE) ||
    (stuck >= 2 && away <= 4)
  )
    return { steer: 0, throttle: 0, arrived: true };
  const detour = stuck > 0.8 ? (Math.floor(stuck / 2) % 2 ? -1 : 1) * 1.1 : 0;
  const want = Math.atan2(dx, dz) + detour;
  const off = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
  // Positive steer turns right, which lowers the heading (lib/foot.ts).
  return {
    steer: Math.max(-1, Math.min(1, -off * 2.5)),
    throttle: Math.abs(off) < 1.2 ? 1 : 0.25,
    arrived: false,
  };
}

export type WalkMode = "auto" | "manual" | null;

/** The auto-walk switch: what each event does to it. */
export function nextWalkMode(
  mode: WalkMode,
  event: "landed" | "takeOver" | "resume" | "arrived" | "limpOver",
): WalkMode {
  switch (event) {
    case "landed":
      return "auto";
    case "takeOver":
    case "arrived":
      return mode ? "manual" : null;
    case "resume":
      return mode ? "auto" : null;
    case "limpOver":
      return null;
  }
}
