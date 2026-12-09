/**
 * The car wash: a real in-bay "rollover" automatic.
 *
 * At a real one you pull into the bay and stop, and a gantry rolls back and
 * forth over the car: presoak spray, then soap foam, then the spinning cloth
 * brushes, then a high pressure rinse. The car comes out dripping and shiny.
 * Here the same cycle takes about seven seconds, the mud comes off a bit at
 * a time (not all at once), and driving out early just stops it with the
 * car partly clean. Pure functions, so the timing is pinned by tests.
 */

import { LANDMARKS } from "./landmarks";
import { MUDFEST_CAR_WASH } from "./mudfest";

/** The bay between the two side walls, along the world Z axis. */
export const WASH_BAY = {
  x: LANDMARKS.carWash.x,
  z: LANDMARKS.carWash.z,
  /** Half the inside width (the walls stand at +-3.8 m). */
  halfWidth: 3.3,
  /** Half the bay length. */
  halfLength: 5,
} as const;

/** Every car wash in the world: home, and the one at the Mudfest gate. */
export const WASH_BAYS: readonly { x: number; z: number }[] = [
  { x: WASH_BAY.x, z: WASH_BAY.z },
  MUDFEST_CAR_WASH,
];

/** The bay a point is inside, or null. */
export function washBayAt(x: number, z: number): { x: number; z: number } | null {
  for (const bay of WASH_BAYS)
    if (
      Math.abs(x - bay.x) <= WASH_BAY.halfWidth &&
      Math.abs(z - bay.z) <= WASH_BAY.halfLength
    )
      return bay;
  return null;
}

export function inWashBay(x: number, z: number): boolean {
  return washBayAt(x, z) !== null;
}

/** Distance to the nearest car wash, for the Wash button. */
export function nearestWashDistance(x: number, z: number): number {
  return Math.min(...WASH_BAYS.map((b) => Math.hypot(x - b.x, z - b.z)));
}

/** Seconds into the cycle each stage starts. */
export const WASH_STAGES = {
  presoak: 0,
  foam: 1.2,
  brush: 2.6,
  rinse: 5,
  done: 7,
} as const;
export const WASH_SECONDS = WASH_STAGES.done;
/** How long the paint stays wet and shiny after the wash, seconds. */
export const WET_SECONDS = 6;
/** Foam slides off this fast once the rinse stops early, seconds. */
export const FOAM_DROP_SECONDS = 0.9;
/** The ride crawls in the bay while the gantry works (push multiplier). */
export const WASH_HOLD = 0.35;
/** Pull in slower than this and the wash starts by itself (m/s). */
export const AUTO_START_SPEED = 6;

export type WashPhase = "idle" | "washing" | "drying";
export type WashState = {
  phase: WashPhase;
  /** Seconds into the cycle while washing. */
  t: number;
  /** Mud on the ride (and its trailer) when the wash started. */
  startMud: number;
  startTrailerMud: number;
  /** 0..1 wet shine, fades out after the wash. */
  wet: number;
  /** 0..1 soap foam left on the ride. */
  foam: number;
  /** False once a wash ran; leaving the bay arms the next one. */
  armed: boolean;
};

export function createWashState(): WashState {
  return {
    phase: "idle",
    t: 0,
    startMud: 0,
    startTrailerMud: 0,
    wet: 0,
    foam: 0,
    armed: true,
  };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (a: number, b: number, t: number) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};

/**
 * Fraction of the starting mud still on the ride `t` seconds in. Nothing
 * comes off during the presoak; the foam loosens it, the brushes take most
 * of it, and the rinse carries off the last of it.
 */
export function mudRemaining(t: number): number {
  return 1 - smooth(WASH_STAGES.foam, WASH_STAGES.rinse + 1.6, t);
}

/** How much foam covers the ride `t` seconds into a full cycle. */
export function foamAt(t: number): number {
  if (t < WASH_STAGES.foam) return 0;
  if (t < WASH_STAGES.rinse)
    return smooth(WASH_STAGES.foam, WASH_STAGES.foam + 1.2, t);
  return 1 - smooth(WASH_STAGES.rinse, WASH_STAGES.done - 0.4, t);
}

export type WashLook = {
  running: boolean;
  /** Clear water jets: presoak and rinse. */
  water: boolean;
  /** White foam jets from the soap arch. */
  soap: boolean;
  /** 0..1 how hard the brushes press in on the ride. */
  brush: number;
  foam: number;
  wet: number;
  /** -1..1 where the gantry is along the ride, back to front. */
  sweep: number;
};

/** Everything the scene needs to draw the wash this frame. */
export function washLook(s: WashState): WashLook {
  const running = s.phase === "washing",
    t = s.t;
  return {
    running,
    water:
      running &&
      (t < WASH_STAGES.foam || (t >= WASH_STAGES.rinse && t < WASH_SECONDS)),
    soap: running && t >= WASH_STAGES.foam && t < WASH_STAGES.brush + 0.4,
    brush: running
      ? smooth(WASH_STAGES.brush - 0.3, WASH_STAGES.brush + 0.3, t) *
        (1 - smooth(WASH_STAGES.rinse - 0.2, WASH_STAGES.rinse + 0.3, t))
      : 0,
    foam: s.foam,
    wet: s.wet,
    // Two passes back and forth over the ride, like a rollover gantry.
    sweep: running ? Math.sin((t / WASH_SECONDS) * Math.PI * 4 - Math.PI / 2) : -1,
  };
}

export type WashInput = {
  dt: number;
  /** The ride is in the bay (and in vehicle mode). */
  inBay: boolean;
  speed: number;
  /** Live mud on the ride and its trailer right now. */
  mud: number;
  trailerMud?: number;
  /** The kid pressed the Wash button. */
  request?: boolean;
};
export type WashEvent = "start" | "done" | "left" | "need-bay" | null;

export function startWash(
  s: WashState,
  mud: number,
  trailerMud = 0,
): WashState {
  return {
    ...s,
    phase: "washing",
    t: 0,
    startMud: clamp01(mud),
    startTrailerMud: clamp01(trailerMud),
    armed: false,
  };
}

/** Advance the wash one frame. Returns the new state and what just happened. */
export function advanceWash(
  s: WashState,
  input: WashInput,
): { state: WashState; event: WashEvent } {
  const dt = input.dt > 0 ? input.dt : 0;
  if (s.phase === "washing") {
    if (!input.inBay)
      return { state: { ...s, phase: "drying", armed: false }, event: "left" };
    const t = s.t + dt;
    const wet = clamp01(s.wet + dt / 0.6);
    if (t >= WASH_SECONDS)
      return {
        state: { ...s, phase: "drying", t: WASH_SECONDS, wet: 1, foam: 0 },
        event: "done",
      };
    return { state: { ...s, t, wet, foam: foamAt(t) }, event: null };
  }
  // Idle or drying: the shine and any leftover foam fade away.
  let next: WashState = {
    ...s,
    wet: clamp01(s.wet - dt / WET_SECONDS),
    foam: clamp01(s.foam - dt / FOAM_DROP_SECONDS),
  };
  if (next.phase === "drying" && next.wet <= 0 && next.foam <= 0)
    next = { ...next, phase: "idle" };
  if (!input.inBay) {
    next = next.armed ? next : { ...next, armed: true };
    return {
      state: next,
      event: input.request ? "need-bay" : null,
    };
  }
  const auto = next.armed && Math.abs(input.speed) < AUTO_START_SPEED;
  if (input.request || auto)
    return {
      state: startWash(next, input.mud, input.trailerMud ?? 0),
      event: "start",
    };
  return { state: next, event: null };
}

/** Mud left on the ride while a wash runs (never more than it has now). */
export function washedMud(s: WashState, current: number): number {
  if (s.phase !== "washing") return current;
  return Math.min(current, s.startMud * mudRemaining(s.t));
}
export function washedTrailerMud(s: WashState, current: number): number {
  if (s.phase !== "washing") return current;
  return Math.min(current, s.startTrailerMud * mudRemaining(s.t));
}

/**
 * The one live wash, shared by the wash runtime (components/CarWash.tsx), the
 * mud runtime (so mud does not pile back on mid-wash) and the drive push
 * (lib/activitiesSession.ts holds the ride slow in the bay).
 */
export const washLive: { state: WashState; request: boolean } = {
  state: createWashState(),
  /** Set by the Wash button; the wash runtime picks it up next frame. */
  request: false,
};

/** A fresh game: forget any wash in progress. */
export function resetWash() {
  washLive.state = createWashState();
  washLive.request = false;
}

/** Push multiplier for the active ride: slow in the bay while washing. */
export function washHoldFactor(x: number, z: number): number {
  return washLive.state.phase === "washing" && inWashBay(x, z) ? WASH_HOLD : 1;
}
