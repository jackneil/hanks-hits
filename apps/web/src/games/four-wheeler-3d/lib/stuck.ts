/**
 * Thick mud: sinking in, slinging it off, and getting really stuck.
 *
 * Real mud is not just slippery. A ride settles into it (the tires sink in a
 * good way, more the deeper the pit), it drags on everything, the steering
 * goes mushy because the front tires plough instead of turning, and the
 * wheels churn. Climbing back out onto firm ground, the tires spin for a
 * moment and fling the caked mud off the tread.
 *
 * The deep pits (MudPatch.deep in lib/activities.ts) are the "really, really
 * muddy" ones: slow down in the middle and the ride sinks to its axles and
 * is STUCK. No gear can drive it out; only a winch pull frees it. The winch
 * calls `winchPull` below; nothing else needs to know how stuck works.
 *
 * Pure functions plus a small per-ride registry. Stuck is not saved: reload
 * inside a deep pit and you simply get stuck again.
 */

import { MUD_PATCHES, type MudPatch } from "./activities";
import { FLOOD_CORE, MUDFEST_SWAMP, swampPitCore } from "./swamp";

const clamp01 = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

export type MudPit = {
  patch: MudPatch;
  deep: boolean;
  /** A shallow muddy trail (Mudfest), not a bog. */
  trail?: boolean;
  /** The Mudfest Swamp (lib/swamp.ts): the deepest, stickiest mud of all. */
  swamp?: boolean;
  /** 0 at the rim, 1 in the middle. */
  core: number;
};

/** The pit under a point, if any. */
/** The swamp as a patch, for code that wants a middle and a size. */
export const SWAMP_PATCH: MudPatch = {
  x: MUDFEST_SWAMP.x,
  z: MUDFEST_SWAMP.z,
  radius: MUDFEST_SWAMP.halfX,
  deep: true,
};

export function mudPitAt(x: number, z: number): MudPit | null {
  const swamp = swampPitCore(x, z);
  if (swamp > 0) return { patch: SWAMP_PATCH, deep: true, swamp: true, core: swamp };
  for (const patch of MUD_PATCHES) {
    const d = Math.hypot(x - patch.x, z - patch.z);
    if (d < patch.radius)
      return {
        patch,
        deep: Boolean(patch.deep),
        trail: Boolean(patch.trail),
        core: 1 - d / patch.radius,
      };
  }
  return null;
}

/**
 * The pit as a ride feels it. One that can churn through the swamp
 * (lib/swamp.ts swampPasses) rides any deep pit like a normal one: tires a
 * third in, not to the axles, so the slop never holds it still.
 */
export function pitForRide(pit: MudPit | null, passes: boolean): MudPit | null {
  return pit?.deep && passes ? { ...pit, deep: false } : pit;
}

/** How far the tires sink, as a share of the tire radius. */
export const SINK_SHARE = {
  /** A muddy trail: the tread squelches in a little. */
  trail: 0.15,
  /** A normal pit: tires settle about a quarter to a third in. */
  normal: 0.3,
  /** A deep pit while still moving: over half the tire is under. */
  deep: 0.6,
  /** Stuck: down to the axles. */
  stuck: 1,
} as const;

/**
 * How deep the ride sits in the mud, in meters (drawn only; the physics
 * wheels stay on the ground). Eases in from the rim so you roll down into it.
 */
export function sinkDepth(
  wheelRadius: number,
  pit: MudPit | null,
  stuck = false,
): number {
  if (!pit) return 0;
  const share = stuck
    ? SINK_SHARE.stuck
    : pit.deep
      ? SINK_SHARE.deep
      : pit.trail
        ? SINK_SHARE.trail
        : SINK_SHARE.normal;
  // Full depth from about a third of the way in.
  const ease = Math.min(1, pit.core / 0.35);
  return Math.max(0, wheelRadius) * share * ease * (stuck ? 1 : ease);
}

/**
 * Linear damping on the chassis in mud: the deeper the tires are in, the
 * harder the slop holds on. 0.1 is firm ground.
 */
export function mudDamping(sinkShare: number, trail = false): number {
  // A trail is slop you can keep rolling through; a bog really holds on.
  if (trail) return 0.4 + 2 * clamp01(sinkShare);
  return 1.2 + 3.5 * clamp01(sinkShare);
}

/** Steering multiplier: front tires plough through thick mud. */
export function mudSteer(pit: MudPit | null): number {
  if (!pit) return 1;
  return pit.deep ? 0.45 : pit.trail ? 0.85 : 0.7;
}

/**
 * Visible wheel churn, 0..1. In mud the tires spin with the gas pedal even
 * when the ride barely moves; stuck they spin uselessly; for a moment after
 * leaving the mud they spin and sling it off.
 */
export function churn(
  inMud: boolean,
  throttle: number,
  wheelspin: number,
  shed: number,
  stuck: boolean,
): number {
  const gas = Math.min(1, Math.abs(throttle));
  let c = clamp01(wheelspin);
  if (inMud) c = Math.max(c, gas * (stuck ? 1 : 0.6));
  return Math.max(c, clamp01(shed) * 0.8);
}

// ---------------------------------------------------------------------------
// Slinging the mud off the tires after a pit.
// ---------------------------------------------------------------------------

/** How long the tires keep slinging mud after they reach firm ground. */
export const SHED_SECONDS = 1;
/** How much of the tire mud comes off over that second. */
export const SHED_CLEAN = 0.65;

export type ShedState = {
  /** Seconds of slinging left. */
  t: number;
  wasInMud: boolean;
  /** 0..1 how much of the tire coat has been flung off since the last pit. */
  cleaned: number;
};
export function createShed(): ShedState {
  return { t: 0, wasInMud: false, cleaned: 0 };
}

/** Advance the shed by one frame. */
export function stepShed(
  s: ShedState,
  input: { dt: number; inMud: boolean; speed: number },
): ShedState {
  const dt = input.dt > 0 ? input.dt : 0;
  if (input.inMud)
    // Back in the slop: the tread loads right back up.
    return { t: 0, wasInMud: true, cleaned: Math.max(0, s.cleaned - dt * 3) };
  let t = s.t;
  if (s.wasInMud && Math.abs(input.speed) > 0.5) t = SHED_SECONDS;
  const slinging = t > 0;
  t = Math.max(0, t - dt);
  const cleaned = slinging
    ? Math.min(1, s.cleaned + (dt / SHED_SECONDS) * SHED_CLEAN)
    : // Riding on, a bit of dust slowly settles back into the tread.
      Math.max(0, s.cleaned - dt / 60);
  return {
    t,
    wasInMud: s.wasInMud && Math.abs(input.speed) <= 0.5,
    cleaned,
  };
}

/** 0..1 how hard the tires are slinging mud right now. */
export function shedAmount(s: ShedState): number {
  return clamp01(s.t / SHED_SECONDS);
}

/** The tire coat after slinging: the body mud stays where it is. */
export function tireMudAfterShed(tireMud: number, s: ShedState): number {
  return clamp01(tireMud * (1 - s.cleaned));
}

// ---------------------------------------------------------------------------
// Stuck.
// ---------------------------------------------------------------------------

/** Slower than this in the middle of a deep pit and the ride bogs down. */
export const STUCK_SPEED = 2;
/** How long it has to bog before it is stuck, seconds. */
export const STUCK_DELAY = 0.6;
/** Only the soupy middle traps a ride: the outer edge can still be driven. */
export const STUCK_CORE = 0.25;
/**
 * A winch frees a stuck ride once it pulls at least this share of the ride's
 * weight, for PULL_SECONDS in a row. Real winches are rated about 1.5 times
 * the vehicle weight; a stuck truck needs roughly half its weight to move.
 */
export const PULL_SHARE = 0.4;
export const PULL_SECONDS = 1.5;
/** After a pull frees it, the ride cannot bog down again for this long. */
export const GRACE_SECONDS = 4;
/** How fast a freed ride slides out along the pull, m/s. */
export const SLIDE_SPEED = 3;

export type StuckState = {
  stuck: boolean;
  /** Seconds spent bogged down (slow in a deep pit). */
  slowFor: number;
  /** Seconds of strong enough winch pull so far. */
  pullFor: number;
  /** Seconds of grace left after being freed. */
  graceFor: number;
  /** Ride mass in kg, for the pull threshold. */
  mass: number;
  /** Set when a pull frees the ride: which way it should slide out. */
  slide: { x: number; z: number } | null;
  /** Why it got stuck, for the hint: a bog, the swamp, or a drowned engine. */
  why?: "mud" | "swamp" | "flood";
  /**
   * Swamp water is in the engine: it stays dead (no gas) until the ride is
   * out of the swamp, but it floods only once per trip in, so a winch can
   * drag it all the way out without it bogging again.
   */
  flooded?: boolean;
};

/** In the swamp, anything slower than this bogs down (it all but stops you). */
export const SWAMP_STUCK_SPEED = 4.5;
/** Past this share of the way in, the swamp grabs a ride that cannot float over it. */
export const SWAMP_STUCK_CORE = 0.12;
/** How fast the swamp swallows a ride that cannot make it, seconds. */
export const SWAMP_STUCK_DELAY = 0.5;
export function createStuck(mass = 1000): StuckState {
  return {
    stuck: false,
    slowFor: 0,
    pullFor: 0,
    graceFor: 0,
    mass,
    slide: null,
  };
}

/** Advance the stuck rule one physics step. */
export function stepStuck(
  s: StuckState,
  input: {
    dt: number;
    pit: MudPit | null;
    speed: number;
    /**
     * The ride's mud rating (lib/mudRig.ts), 0 when left out. A great
     * mudder only bogs down in the very middle, and only if it stops.
     */
    rating?: number;
    /**
     * In the swamp: can this ride churn through (lib/swamp.ts swampPasses),
     * and does its engine gulp water in the deep middle (swampFloods)?
     */
    swamp?: { passes: boolean; floods: boolean };
    /**
     * A winch (or the hill winch) is dragging this ride: it never bogs down
     * or floods again on the way out.
     */
    towed?: boolean;
  },
): StuckState {
  const dt = input.dt > 0 ? input.dt : 0;
  const graceFor = Math.max(0, s.graceFor - dt);
  // Stuck only holds while the ride is still in the mud. Moved out some other
  // way (reset, "Find your ride", carried off on a trailer), it drives again:
  // nothing else frees it, so it would never move under its own power.
  if (s.stuck && !input.pit)
    return { ...s, stuck: false, slowFor: 0, pullFor: 0, graceFor: GRACE_SECONDS, flooded: false };
  if (s.stuck) return { ...s, graceFor };
  if (input.pit?.swamp) {
    const rules = input.swamp ?? { passes: false, floods: true };
    // Pulled up to the shallow edge: the engine dries out and runs again.
    if (s.flooded && input.pit.core < SWAMP_STUCK_CORE) return { ...s, slowFor: 0, graceFor, flooded: false };
    if (graceFor > 0 || input.towed || s.flooded) return { ...s, slowFor: 0, graceFor };
    // No snorkel out in the deep middle: the engine drowns on the spot.
    if (rules.floods && input.pit.core > FLOOD_CORE)
      return { ...s, stuck: true, slowFor: 0, pullFor: 0, graceFor, why: "flood", flooded: true };
    if (rules.passes) return { ...s, slowFor: 0, graceFor };
    const bogging =
      input.pit.core > SWAMP_STUCK_CORE && Math.abs(input.speed) < SWAMP_STUCK_SPEED;
    const slowFor = bogging ? s.slowFor + dt : 0;
    if (slowFor >= SWAMP_STUCK_DELAY)
      return { ...s, stuck: true, slowFor: 0, pullFor: 0, graceFor, why: "swamp" };
    return { ...s, slowFor, graceFor };
  }
  // Out of the swamp water: a flooded engine dries out and starts again.
  if (s.flooded) s = { ...s, flooded: false };
  if (input.towed) return { ...s, slowFor: 0, graceFor };
  const r = Math.max(0, Math.min(1, input.rating ?? 0));
  // A ride built for the swamp (monster class, paddles, 54"+ tires) churns
  // through every bog too, even starting from a standstill in the middle.
  const bogging =
    !input.swamp?.passes &&
    Boolean(input.pit?.deep) &&
    (input.pit?.core ?? 0) > STUCK_CORE + 0.45 * r &&
    Math.abs(input.speed) < STUCK_SPEED * (1 - 0.6 * r) &&
    graceFor <= 0;
  const slowFor = bogging ? s.slowFor + dt : 0;
  if (slowFor >= STUCK_DELAY * (1 + 2 * r))
    return { ...s, stuck: true, slowFor: 0, pullFor: 0, graceFor, why: "mud" };
  return { ...s, slowFor, graceFor };
}

/**
 * One step of winch pull on a stuck ride. `force` is in newtons, `dir` the
 * pull direction on the ground. A pull strong enough for PULL_SECONDS frees
 * it; a weak or broken pull starts the count over.
 */
export function pullStuck(
  s: StuckState,
  force: number,
  dt: number,
  dir: { x: number; z: number } = { x: 0, z: 1 },
): StuckState {
  if (!s.stuck) return s;
  const needed = PULL_SHARE * Math.max(1, s.mass) * 9.81;
  const pullFor = force >= needed ? s.pullFor + Math.max(0, dt) : 0;
  if (pullFor < PULL_SECONDS) return { ...s, pullFor };
  const len = Math.hypot(dir.x, dir.z) || 1;
  return {
    ...s,
    stuck: false,
    pullFor: 0,
    slowFor: 0,
    graceFor: GRACE_SECONDS,
    slide: { x: dir.x / len, z: dir.z / len },
  };
}

// ---------------------------------------------------------------------------
// The live registry: one state per fleet ride, kept for this session only.
// ---------------------------------------------------------------------------

const rides = new Map<string, StuckState>();

/** The live stuck state for a ride (creates a fresh one). */
export function stuckState(rideId: string, mass?: number): StuckState {
  let s = rides.get(rideId);
  if (!s) {
    s = createStuck(mass);
    rides.set(rideId, s);
  } else if (mass && mass !== s.mass) {
    s = { ...s, mass };
    rides.set(rideId, s);
  }
  return s;
}
export function setStuckState(rideId: string, s: StuckState) {
  rides.set(rideId, s);
}

/** True while the ride is bogged to its axles and needs a winch. */
export function isStuck(rideId: string): boolean {
  return Boolean(rides.get(rideId)?.stuck);
}

/**
 * The winch API: call every frame the winch line is pulling on a stuck ride.
 * Returns true on the frame the ride comes free (it then slides out along
 * `dir` on its own).
 */
export function winchPull(
  rideId: string,
  force: number,
  dt: number,
  dir?: { x: number; z: number },
): boolean {
  const s = rides.get(rideId);
  if (!s?.stuck) return false;
  const next = pullStuck(s, force, dt, dir);
  rides.set(rideId, next);
  return !next.stuck;
}

/** The pull a ride needs, in newtons, so a winch can show a strain meter. */
export function pullNeeded(rideId: string): number {
  return PULL_SHARE * Math.max(1, rides.get(rideId)?.mass ?? 1000) * 9.81;
}

/** Free a ride outright (a tow, a reset). */
export function unstick(rideId: string) {
  const s = rides.get(rideId);
  if (s)
    rides.set(rideId, {
      ...s,
      stuck: false,
      slowFor: 0,
      pullFor: 0,
      graceFor: GRACE_SECONDS,
    });
}

/** The vehicle takes the slide-out direction once, the frame after a pull frees it. */
export function takeSlide(rideId: string): { x: number; z: number } | null {
  const s = rides.get(rideId);
  if (!s?.slide) return null;
  rides.set(rideId, { ...s, slide: null });
  return s.slide;
}

/** Forget every ride (a new game). */
export function resetStuck() {
  rides.clear();
}

/** The hint shown the moment a ride gets stuck. */
export const STUCK_HINT =
  "You're stuck! Use a winch to pull yourself out. Walk to the front of a ride and tap W or Open Winch.";

/**
 * Live mud readouts the vehicle publishes each frame for the effects and
 * the tire look (components/Effects.tsx, components/CarWash.tsx).
 */
export const liveMudFx = {
  /** 0..1 slinging mud off the tires after a pit. */
  shed: 0,
  /** 0..1 how much of the tire coat has been flung off. */
  tireCleaned: 0,
  /** 0..1 visible wheel churn. */
  churn: 0,
  /** In mud right now, and stuck. */
  inMud: false,
  stuck: false,
};
