/**
 * More stuck hints, for the newer things in the world. Hank: "it should give
 * you a hint whenever somebody gets stuck on something."
 *
 * Same idea as lib/stuckHints.ts: the runtime feeds one sample a frame
 * (components/AdventureRuntime.tsx), each situation has to keep going for a
 * few seconds before its hint speaks up, each hint then rests for a few
 * minutes (the Tesla buttons tip only once a session), and nothing shows
 * while a window or menu is open. Pure functions, so every hint is tested
 * (__tests__/featureHints.test.ts).
 *
 * Hints that already live elsewhere, checked and left alone:
 *   - stuck in a deep mud pit: lib/stuck.ts STUCK_HINT (the moment it bogs
 *     down, then every 5 s while the kid keeps flooring it)
 *   - spinning on the Mudfest hill: lib/hillWinch.ts HILL_HINTS.tooSlick
 *   - the spreader running empty: components/SeedSpreader.tsx
 *   - can't afford something: lib/stuckHints.ts "no-money"
 *   - the army base and war: the army builder's own hints
 */

import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

export type FeatureHintId =
  | "fuel-hop-out"
  | "wrong-pump-gas"
  | "wrong-pump-electric"
  | "tesla-buttons"
  | "stunt-fans"
  | "stunt-not-tesla"
  | "spreader-fill"
  | "grass-growing"
  | "lift-winch";

export const FEATURE_HINTS: Record<FeatureHintId, string> = {
  "fuel-hop-out": "⛽ You're at the pump! Hop out and tap Fuel (or Charge) next to your ride.",
  "wrong-pump-gas":
    "🔌 This ride runs on electricity, not gas. Park in a green charger spot and hop out to Charge.",
  "wrong-pump-electric":
    "⛽ This ride runs on gas. Park next to a gas pump and hop out to Fuel.",
  "tesla-buttons":
    "🚀 Your Tesla Roadster has superpowers! Try Thrusters (press O), Jump, Barrel roll, Fans and Fly.",
  "stunt-fans": "🌬️ Turn Fans ON to drive the half circle upside down!",
  "stunt-not-tesla":
    "🚀 Only a Tesla Roadster with Fans ON can hang on up there. Buy one at the dealership!",
  get "spreader-fill"() {
    return isCoarsePointer()
      ? "🌱 Walk up to the spreader and tap its button to pour in a bag of grass seed."
      : "🌱 Press E to pour a bag of grass seed into the spreader.";
  },
  "grass-growing": "🌱 Grass takes 2 game days to grow. Sleep at home to skip time!",
  "lift-winch":
    "💪 Too heavy to lift! Use a winch instead: walk to the front of a ride and tap Open Winch.",
};

/** How long a hint rests before it may show again. */
export const FEATURE_COOLDOWN_MS = 3 * 60_000;
/** Shown once, then never again this session. */
const ONCE: ReadonlySet<FeatureHintId> = new Set(["tesla-buttons"]);

/** Seconds a situation has to last before its hint shows. */
export const FEATURE_AFTER: Record<Exclude<FeatureHintId, "lift-winch">, number> = {
  "fuel-hop-out": 3,
  "wrong-pump-gas": 3,
  "wrong-pump-electric": 3,
  "tesla-buttons": 2,
  "stunt-fans": 1.5,
  "stunt-not-tesla": 1.5,
  "spreader-fill": 6,
  "grass-growing": 5,
};

/** "Low": the gauge is under this many percent. */
export const LOW_FUEL = 30;

export type FeatureSample = {
  /** A window, menu, card or the pause screen is open. */
  busy: boolean;
  mode: string;
  /** Forward speed of the ride in m/s. */
  speed: number;
  /** The ride being driven (vehicle mode). */
  rideType?: string;
  /** What it runs on: "gas", "electric" or "none" (bikes, horses). */
  fuelKind?: string;
  /** Its fuel gauge, 0-100. */
  gauge?: number;
  /** The ride is sitting in a gas pump lane / a charger bay. */
  atGasPump?: boolean;
  atCharger?: boolean;
  /** On the Tesla Stunt Ramp's run-up lane or the curve itself. */
  onStuntLane?: boolean;
  /** The Roadster's suction fans are on. */
  fansOn?: boolean;
  /** The E prompt to fill a spreader is up (and there is seed to pour). */
  spreaderPrompt?: boolean;
  /** On foot over sown grass that has not grown in yet. */
  onGrowingGrass?: boolean;
};

export type FeatureTracker = {
  timers: Record<string, number>;
  lastShown: Record<string, number>;
  /** When the kid last tried to lift a ride (ms), and how many tries in a row. */
  lifts: { at: number; count: number };
};

export function createFeatureTracker(): FeatureTracker {
  return { timers: {}, lastShown: {}, lifts: { at: -Infinity, count: 0 } };
}

function allow(t: FeatureTracker, id: FeatureHintId, now: number): boolean {
  const last = t.lastShown[id];
  if (last !== undefined && (ONCE.has(id) || now - last < FEATURE_COOLDOWN_MS)) return false;
  t.lastShown[id] = now;
  return true;
}

/** Which situations are true right now. */
export function featureConditions(s: FeatureSample): Record<keyof typeof FEATURE_AFTER, boolean> {
  const driving = s.mode === "vehicle";
  const parked = driving && Math.abs(s.speed) < 0.6;
  const electric = s.fuelKind === "electric",
    gas = s.fuelKind === "gas";
  const tesla = s.rideType === "tesla";
  return {
    "fuel-hop-out":
      parked && (s.gauge ?? 100) < LOW_FUEL && ((gas && !!s.atGasPump) || (electric && !!s.atCharger)),
    "wrong-pump-gas": parked && electric && !!s.atGasPump,
    "wrong-pump-electric": parked && gas && !!s.atCharger,
    "tesla-buttons": driving && tesla,
    "stunt-fans": driving && tesla && !!s.onStuntLane && !s.fansOn,
    "stunt-not-tesla": driving && !tesla && !!s.onStuntLane,
    "spreader-fill": (driving || s.mode === "foot") && !!s.spreaderPrompt,
    "grass-growing": s.mode === "foot" && !!s.onGrowingGrass,
  };
}

/**
 * Feed one sample. Returns the hint to show now, or null. Timers only run
 * while the situation keeps going and reset whenever a menu is open.
 */
export function stepFeatureHints(
  t: FeatureTracker,
  s: FeatureSample,
  dt: number,
  now: number,
): FeatureHintId | null {
  if (s.busy) {
    t.timers = {};
    return null;
  }
  const conditions = featureConditions(s);
  let show: FeatureHintId | null = null;
  for (const id of Object.keys(conditions) as (keyof typeof conditions)[]) {
    if (!conditions[id]) {
      t.timers[id] = 0;
      continue;
    }
    t.timers[id] = (t.timers[id] ?? 0) + dt;
    if (t.timers[id] >= FEATURE_AFTER[id]) {
      t.timers[id] = 0;
      if (!show && allow(t, id, now)) show = id;
    }
  }
  return show;
}

/**
 * The kid tried to lift a ride. The first try just says "too heavy"; trying
 * again within a minute points at the winch (then rests a few minutes).
 */
export function noteHeavyLift(t: FeatureTracker, isRide: boolean, now: number): FeatureHintId | null {
  if (!isRide) return null;
  t.lifts.count = now - t.lifts.at < 60_000 ? t.lifts.count + 1 : 1;
  t.lifts.at = now;
  if (t.lifts.count >= 2 && allow(t, "lift-winch", now)) {
    t.lifts.count = 0;
    return "lift-winch";
  }
  return null;
}

/** The one tracker the running game uses. */
export const gameFeatureTracker = createFeatureTracker();
