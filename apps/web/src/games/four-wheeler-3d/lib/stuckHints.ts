/**
 * Stuck hints: the game notices when a kid is stuck and says what to do,
 * once, in friendly words. Each hint waits a few minutes before it can show
 * again, and nothing shows while a window or menu is open.
 *
 * The rules are plain functions so they are easy to test; the runtime feeds
 * them one sample a frame (components/AdventureRuntime.tsx).
 */

import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

export type StuckId =
  | "gas-stuck"
  | "neutral"
  | "plane-ground"
  | "max-height"
  | "no-money"
  | "locked-aircraft";

export const STUCK_HINTS: Record<StuckId, string> = {
  get "gas-stuck"() {
    return isCoarsePointer()
      ? "Stuck? Tap 🔄 at the top to flip back onto your wheels. In mud, try LOW gear."
      : "Stuck? Tap 🔄 at the top to flip back onto your wheels (or press R). In mud, try LOW gear.";
  },
  neutral: "You're in NEUTRAL, so the gas won't push you. Tap DRIVE on the gear stick!",
  "plane-ground":
    "Keep holding GAS and zoom straight down the runway. When you're fast, tap Climb!",
  "max-height":
    "You're as high as you can fly! Tap Level to fly flat, or Descend to come down.",
  "no-money":
    "Need more cash? Tap ❓ Help and ask “How do I make money?” Fishing, races and farming all pay!",
  "locked-aircraft":
    "This aircraft is locked. Buy the Aircraft Package at the Anything Store to fly every plane, jet and helicopter!",
};

/** How long a hint waits before it may show again. */
export const STUCK_COOLDOWN_MS = 3 * 60_000;
/** Seconds of being stuck before each hint speaks up. */
export const STUCK_AFTER: Record<"gas-stuck" | "neutral" | "plane-ground" | "max-height", number> = {
  "gas-stuck": 4,
  neutral: 2.5,
  "plane-ground": 7,
  "max-height": 2,
};
/** The sky ceiling in lib/transport.ts is 350 m; this is "basically there". */
export const MAX_FLY_HEIGHT = 345;

export type StuckSample = {
  mode: string;
  /** A window, menu, card or the pause screen is open. */
  busy: boolean;
  throttle: number;
  brake: number;
  speed: number;
  gear?: string;
  /** Aircraft only: how high the craft sits above where it would land. */
  altitude: number;
  /** Aircraft only: height above sea level (the ceiling is absolute). */
  height: number;
  helicopter: boolean;
  /**
   * Bogged to the axles in a deep mud pit (lib/stuck.ts). That has its own
   * winch hint, so the "flip back / LOW gear" hint stays quiet.
   */
  stuckInMud?: boolean;
};

export type StuckTracker = {
  timers: Record<string, number>;
  lastShown: Record<string, number>;
};
export function createStuckTracker(): StuckTracker {
  return { timers: {}, lastShown: {} };
}

/** True (and remembered) when this hint has not shown in the last few minutes. */
export function allowStuckHint(
  t: StuckTracker,
  id: StuckId,
  now: number,
): boolean {
  const last = t.lastShown[id];
  if (last !== undefined && now - last < STUCK_COOLDOWN_MS) return false;
  t.lastShown[id] = now;
  return true;
}

/** Which stuck situations are true right now, one sample at a time. */
export function stuckConditions(s: StuckSample) {
  const gas = s.throttle > 0.5 && s.brake < 0.1;
  return {
    neutral: s.mode === "vehicle" && gas && s.gear === "neutral",
    "gas-stuck":
      s.mode === "vehicle" &&
      gas &&
      s.gear !== "neutral" &&
      Math.abs(s.speed) < 0.4 &&
      !s.stuckInMud,
    "plane-ground":
      s.mode === "aircraft" && !s.helicopter && gas && s.altitude < 1.5,
    "max-height": s.mode === "aircraft" && s.height >= MAX_FLY_HEIGHT,
  } as const;
}

/**
 * Feed one sample. Returns the hint to show now, or null. Timers only count
 * while the situation keeps going, and everything resets while a menu is open.
 */
export function stepStuck(
  t: StuckTracker,
  s: StuckSample,
  dt: number,
  now: number,
): StuckId | null {
  if (s.busy) {
    t.timers = {};
    return null;
  }
  const conditions = stuckConditions(s);
  let show: StuckId | null = null;
  for (const id of Object.keys(conditions) as (keyof typeof conditions)[]) {
    if (!conditions[id]) {
      t.timers[id] = 0;
      continue;
    }
    t.timers[id] = (t.timers[id] ?? 0) + dt;
    if (t.timers[id] >= STUCK_AFTER[id]) {
      t.timers[id] = 0;
      if (!show && allowStuckHint(t, id, now)) show = id;
    }
  }
  return show;
}

/** The one tracker the running game uses. */
export const gameStuckTracker = createStuckTracker();
