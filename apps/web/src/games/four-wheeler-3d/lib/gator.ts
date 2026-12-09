/**
 * Hank: "One alligator in the swamp." He picked "Swim and snap".
 *
 * One friendly gator cruises the Mudfest Swamp's open water. Come within
 * SNAP_RANGE and it turns, lunges a little way and goes SNAP: a splash, a
 * gentle push back and a hint. It never hurts anyone, never holds up a
 * winch pull and dives out of the way of monster trucks crossing the swamp.
 *
 * Pure rules here (one state, stepped in place so nothing is allocated per
 * frame); components/Gator.tsx draws it, plays the sounds and does the push.
 * It is not wildlife: not in lib/hunting.ts, so it can't be shot, counted or
 * run over, and it has no collider (nothing can get stuck on it).
 */
import { MUDFEST_SWAMP, swampPoint, swampReach } from "./swamp";

export const GATOR = {
  /** Nose to tail tip, meters. */
  length: 3.5,
  /** The player this close (meters) makes it snap. */
  snapRange: 6,
  /** Seconds before it can snap again. */
  cooldown: 5,
  /** Cruising speed, m/s (a slow paddle). */
  cruise: 0.6,
  /** Swimming away after a snap, and under water, m/s. */
  hurry: 1.4,
  /** How far the lunge carries it, m/s for LUNGE seconds. */
  lungeSpeed: 3,
  /** It stays this far in from the shore (share of the swamp's reach). */
  maxReach: 0.72,
  /** A monster-class ride this close sends it diving out of the lane. */
  diveRange: 14,
} as const;

/** Seconds of turning to face you, then of lunging (the jaw opens and shuts). */
export const TURN_SECONDS = 0.45;
export const LUNGE_SECONDS = 0.6;
/** Share of the lunge when the jaw slams shut. */
export const SNAP_AT = 0.6;
/** How far a snap pushes you back: a step on foot (m), a nudge in a ride (m/s). */
export const PUSH_STEP = 1.2;
export const PUSH_NUDGE = 1.5;

export const GATOR_HINT = "🐊 SNAP! The gator says, back off!";

export type GatorPhase = "cruise" | "dive" | "turn" | "lunge" | "away";

export type GatorState = {
  x: number;
  z: number;
  heading: number;
  phase: GatorPhase;
  /** Seconds in this phase. */
  t: number;
  /** Where it is swimming to. */
  tx: number;
  tz: number;
  /** 0 floating (eyes and ridges out), 1 under water. */
  sink: number;
  /** 0 shut, 1 wide open. */
  jaw: number;
  /** Seconds left before it may snap again. */
  cooldown: number;
  /** Seconds to the next blink; under 0 the eyes are shut. */
  blinkIn: number;
  /** Swimming speed right now (the tail sways faster when it hurries). */
  speed: number;
  /** Set during the lunge once the jaw has slammed shut. */
  snapped: boolean;
};

export type GatorInput = {
  dt: number;
  /** Where the player is, or null (not in the world). */
  player: { x: number; z: number } | null;
  /** A winch or the hill winch is towing: no snapping at all. */
  towed: boolean;
  /** The player is in a monster truck (or another swamp-crossing rig). */
  bigRide: boolean;
  /** 0..1 random numbers (Math.random in the game, seeded in tests). */
  rand: () => number;
};

/** What a step produced: did it snap, and which way to push the player. */
export type GatorEvent = { snap: boolean; pushX: number; pushZ: number };

export function createGator(): GatorState {
  const start = swampPoint(0.45, 0.9);
  const to = swampPoint(0.5, 2.4);
  return {
    x: start.x,
    z: start.z,
    heading: Math.atan2(to.x - start.x, to.z - start.z),
    phase: "cruise",
    t: 0,
    tx: to.x,
    tz: to.z,
    sink: 0,
    jaw: 0,
    cooldown: 0,
    blinkIn: 3,
    speed: 0,
    snapped: false,
  };
}

/** True when a point is in the open water the gator may swim in. */
export function inGatorWater(x: number, z: number): boolean {
  return swampReach(x, z) <= GATOR.maxReach + 1e-6;
}

/** Pull a point back inside the open water (toward the middle). */
function keepInWater(s: GatorState) {
  for (let i = 0; i < 8; i++) {
    const r = swampReach(s.x, s.z);
    if (r <= GATOR.maxReach) return;
    const k = (GATOR.maxReach / r) * 0.98;
    s.x = MUDFEST_SWAMP.x + (s.x - MUDFEST_SWAMP.x) * k;
    s.z = MUDFEST_SWAMP.z + (s.z - MUDFEST_SWAMP.z) * k;
  }
}

/** A new spot to swim to; away from `from` when given. */
function pickTarget(s: GatorState, rand: () => number, from?: { x: number; z: number }) {
  let best = { x: s.x, z: s.z },
    bestScore = -Infinity;
  for (let i = 0; i < 6; i++) {
    const p = swampPoint(0.15 + rand() * (GATOR.maxReach - 0.2), rand() * Math.PI * 2);
    const far = Math.hypot(p.x - s.x, p.z - s.z);
    const score = from ? Math.hypot(p.x - from.x, p.z - from.z) : far > 8 ? far : -1;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  s.tx = best.x;
  s.tz = best.z;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turn toward a heading at up to `rate` rad/s. */
function turnTo(s: GatorState, want: number, rate: number, dt: number) {
  const d = wrap(want - s.heading);
  const step = rate * dt;
  s.heading = wrap(s.heading + Math.max(-step, Math.min(step, d)));
}

function swim(s: GatorState, speed: number, turnRate: number, dt: number) {
  turnTo(s, Math.atan2(s.tx - s.x, s.tz - s.z), turnRate, dt);
  s.speed = speed;
  s.x += Math.sin(s.heading) * speed * dt;
  s.z += Math.cos(s.heading) * speed * dt;
}

const event: GatorEvent = { snap: false, pushX: 0, pushZ: 0 };

/**
 * Advance the gator one frame, in place. The returned event object is
 * reused every call: read it before the next step.
 */
export function stepGator(s: GatorState, input: GatorInput): GatorEvent {
  const dt = Number.isFinite(input.dt) && input.dt > 0 ? Math.min(input.dt, 0.25) : 0;
  event.snap = false;
  event.pushX = event.pushZ = 0;
  s.t += dt;
  s.cooldown = Math.max(0, s.cooldown - dt);
  s.blinkIn -= dt;
  if (s.blinkIn < -0.15) s.blinkIn = 2.5 + input.rand() * 5;

  const p = input.player;
  const d = p ? Math.hypot(p.x - s.x, p.z - s.z) : Infinity;

  // A monster truck coming through: duck under and get out of its lane.
  if (p && input.bigRide && d < GATOR.diveRange && s.phase !== "dive") {
    s.phase = "dive";
    s.t = 0;
    s.jaw = 0;
    pickTarget(s, input.rand, p);
  }
  // Close enough: turn and snap (never while a winch is towing).
  else if (
    p &&
    !input.bigRide &&
    !input.towed &&
    s.cooldown <= 0 &&
    d < GATOR.snapRange &&
    (s.phase === "cruise" || s.phase === "dive")
  ) {
    s.phase = "turn";
    s.t = 0;
    s.snapped = false;
  }

  switch (s.phase) {
    case "cruise": {
      s.sink = Math.max(0, s.sink - dt * 0.8);
      s.jaw = Math.max(0, s.jaw - dt * 3);
      swim(s, GATOR.cruise, 0.5, dt);
      if (Math.hypot(s.tx - s.x, s.tz - s.z) < 2) {
        // Now and then it slips under and comes up somewhere else.
        if (input.rand() < 0.3) {
          s.phase = "dive";
          s.t = 0;
        }
        pickTarget(s, input.rand);
      }
      break;
    }
    case "dive": {
      s.jaw = 0;
      // Down for a bit, a long swim under water, then up again.
      s.sink = Math.min(1, s.sink + dt * 0.9);
      swim(s, s.sink > 0.8 ? GATOR.hurry : GATOR.cruise, 0.9, dt);
      const there = Math.hypot(s.tx - s.x, s.tz - s.z) < 2;
      const clear = !p || !input.bigRide || d > GATOR.diveRange + 4;
      if ((there || s.t > 25) && clear) {
        s.phase = "cruise";
        s.t = 0;
        pickTarget(s, input.rand);
      } else if (there) pickTarget(s, input.rand, p ?? undefined);
      break;
    }
    case "turn": {
      s.sink = Math.max(0, s.sink - dt * 3);
      s.speed = 0.3;
      if (p) turnTo(s, Math.atan2(p.x - s.x, p.z - s.z), 4, dt);
      s.jaw = Math.min(0.35, s.jaw + dt);
      if (s.t >= TURN_SECONDS) {
        s.phase = "lunge";
        s.t = 0;
      }
      break;
    }
    case "lunge": {
      const k = Math.min(1, s.t / LUNGE_SECONDS);
      s.speed = GATOR.lungeSpeed * (1 - k);
      s.x += Math.sin(s.heading) * s.speed * dt;
      s.z += Math.cos(s.heading) * s.speed * dt;
      // Wide open on the way in, then SNAP shut.
      s.jaw = k < SNAP_AT ? Math.min(1, k / (SNAP_AT * 0.7)) : 0;
      if (!s.snapped && k >= SNAP_AT) {
        s.snapped = true;
        event.snap = true;
        const ux = p ? p.x - s.x : Math.sin(s.heading),
          uz = p ? p.z - s.z : Math.cos(s.heading);
        const l = Math.hypot(ux, uz) || 1;
        event.pushX = ux / l;
        event.pushZ = uz / l;
      }
      if (k >= 1) {
        s.phase = "away";
        s.t = 0;
        s.cooldown = GATOR.cooldown;
        pickTarget(s, input.rand, p ?? undefined);
      }
      break;
    }
    case "away": {
      s.jaw = Math.max(0, s.jaw - dt * 3);
      swim(s, GATOR.hurry, 1.6, dt);
      if (s.cooldown <= 0) {
        s.phase = "cruise";
        s.t = 0;
      }
      break;
    }
  }
  keepInWater(s);
  return event;
}

