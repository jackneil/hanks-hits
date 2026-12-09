/**
 * Falling off the edge of the world.
 *
 * The ground is a 32 x 32 grid of chunks, so it simply stops at about
 * 2,000 m out. Drive past that and there is no collider left to hold the
 * ride up: it falls forever into nothing and the trip is over. Rather than
 * wall the world off, a rescue chopper flies out, hooks the ride on a rope,
 * carries it back over solid ground and sets it down.
 *
 * Everything here is pure math so the whole flight can be tested without a
 * canvas. The component in components/Rescue.tsx just draws what these
 * functions say and teleports the ride to `ridePose`.
 */

import { WORLD } from "./constants";
import { heightAt } from "./terrain";

/** The world runs from -2000 to +2000 on both axes. */
export const WORLD_HALF = WORLD.SIZE / 2;
/** How far past the edge counts as gone. A few meters of slop is forgiving. */
export const EDGE_MARGIN = 6;
/** Where the rescue sets you down: comfortably back inside the fence line. */
export const RESCUE_INSET = 25;
/** This far below the ground means the floor is missing, not a ditch. */
export const FALL_DEPTH = 12;
/** No second rescue for this long, so one bad landing cannot loop. */
export const RESCUE_COOLDOWN_SECONDS = 10;
/** How high the rope hauls the ride before the chopper flies home. */
export const LIFT_HEIGHT = 10;
/** How far above the ride the chopper hovers. */
export const HOVER_HEIGHT = 12;

export type RescuePhase =
  "fly-in" | "hook" | "lift" | "carry" | "lower" | "done";

/** How long each part of the rescue takes, in seconds. */
export const RESCUE_PHASE_SECONDS: Record<
  Exclude<RescuePhase, "done">,
  number
> = {
  "fly-in": 3,
  hook: 1,
  lift: 1.5,
  carry: 3,
  lower: 1.5,
};

/** The order the rescue runs in. */
export const RESCUE_PHASES: RescuePhase[] = [
  "fly-in",
  "hook",
  "lift",
  "carry",
  "lower",
  "done",
];

/** Kid words for the HUD, one per phase. */
export const RESCUE_PHASE_LABELS: Record<RescuePhase, string> = {
  "fly-in": "Rescue chopper on the way...",
  hook: "Dropping the rope...",
  lift: "Hooked on! Lifting you up...",
  carry: "Flying you back to the map...",
  lower: "Setting you down easy...",
  done: "Back on solid ground!",
};

export type RescuePoint = { x: number; y: number; z: number };

export type RescueState = {
  phase: RescuePhase;
  /** Seconds spent in the current phase. */
  elapsed: number;
  /** Where the ride was stranded. */
  from: RescuePoint;
  /** Where the ride gets set down. */
  to: RescuePoint;
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Smooth start and stop, so the chopper never snaps into place. */
function ease(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Has the ride left the world? Either it is past the edge on x or z, or it
 * has dropped far below the ground, which only happens where the ground ran
 * out. `y` is optional so a flat map check can skip it.
 */
export function isOffMap(x: number, z: number, y?: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  const limit = WORLD_HALF - EDGE_MARGIN;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return true;
  if (y !== undefined && Number.isFinite(y) && y < heightAt(x, z) - FALL_DEPTH)
    return true;
  return false;
}

/** The nearest spot back on the map, a safe 25 m inside the edge. */
export function rescueTarget(x: number, z: number): { x: number; z: number } {
  const inner = WORLD_HALF - RESCUE_INSET;
  return {
    x: Number.isFinite(x) ? clamp(x, -inner, inner) : 0,
    z: Number.isFinite(z) ? clamp(z, -inner, inner) : 0,
  };
}

/**
 * Which way to face so the ride points back at the middle of the map.
 * Forward in this game is (cos h, -sin h) on the ground plane.
 */
export function headingToCenter(x: number, z: number): number {
  if (x === 0 && z === 0) return 0;
  return Math.atan2(z, -x);
}

/** Enough time has passed since the last rescue ended to allow another. */
export function rescueReady(now: number, lastEndedAt: number): boolean {
  return now - lastEndedAt >= RESCUE_COOLDOWN_SECONDS;
}

export function createRescue(from: RescuePoint, to: RescuePoint): RescueState {
  return { phase: "fly-in", elapsed: 0, from: { ...from }, to: { ...to } };
}

/**
 * Run the clock forward. Phases roll over one after another, and any
 * leftover time carries into the next one so a long frame never stalls.
 */
export function advanceRescue(state: RescueState, dt: number): RescueState {
  if (state.phase === "done" || !(dt > 0)) return state;
  let phase: RescuePhase = state.phase;
  let elapsed = state.elapsed + dt;
  while (phase !== "done") {
    const span = RESCUE_PHASE_SECONDS[phase as Exclude<RescuePhase, "done">];
    if (elapsed < span) break;
    elapsed -= span;
    phase = RESCUE_PHASES[RESCUE_PHASES.indexOf(phase) + 1];
  }
  if (phase === "done") elapsed = 0;
  return { ...state, phase, elapsed };
}

/** How far through the current phase, 0 to 1. */
export function phaseProgress(state: RescueState): number {
  if (state.phase === "done") return 1;
  const span =
    RESCUE_PHASE_SECONDS[state.phase as Exclude<RescuePhase, "done">];
  return clamp(state.elapsed / span, 0, 1);
}

/** The height the rope hauls the ride up to before the flight home. */
export function liftTopY(state: RescueState): number {
  return Math.max(state.from.y, state.to.y) + LIFT_HEIGHT;
}

/** Where the ride (and whoever is in it) should be right now. */
export function ridePose(state: RescueState): RescuePoint {
  const { from, to } = state;
  const top = liftTopY(state);
  const t = ease(phaseProgress(state));
  switch (state.phase) {
    case "fly-in":
    case "hook":
      return { ...from };
    case "lift":
      return { x: from.x, y: lerp(from.y, top, t), z: from.z };
    case "carry":
      return { x: lerp(from.x, to.x, t), y: top, z: lerp(from.z, to.z, t) };
    case "lower":
      return { x: to.x, y: lerp(top, to.y, t), z: to.z };
    default:
      return { ...to };
  }
}

/** Where the chopper should be right now. It is always straight overhead. */
export function chopperPose(state: RescueState): RescuePoint {
  const { from, to } = state;
  const top = liftTopY(state);
  const t = ease(phaseProgress(state));
  // It comes in high and wide, from off past the fog.
  const start = { x: from.x + 220, y: from.y + 90, z: from.z + 220 };
  switch (state.phase) {
    case "fly-in":
      return {
        x: lerp(start.x, from.x, t),
        y: lerp(start.y, from.y + HOVER_HEIGHT, t),
        z: lerp(start.z, from.z, t),
      };
    case "hook":
      return { x: from.x, y: from.y + HOVER_HEIGHT, z: from.z };
    case "lift":
      return {
        x: from.x,
        y: lerp(from.y + HOVER_HEIGHT, top + HOVER_HEIGHT, t),
        z: from.z,
      };
    case "carry":
      return {
        x: lerp(from.x, to.x, t),
        y: top + HOVER_HEIGHT,
        z: lerp(from.z, to.z, t),
      };
    default:
      return { x: to.x, y: top + HOVER_HEIGHT, z: to.z };
  }
}

/**
 * How much rope is hanging. Nothing until the hook drops, then it always
 * reaches from the chopper down to the ride.
 */
export function ropeLength(state: RescueState): number {
  if (state.phase === "fly-in") return 0;
  const drop = chopperPose(state).y - ridePose(state).y;
  const out = state.phase === "hook" ? drop * ease(phaseProgress(state)) : drop;
  return Math.max(0, out);
}
