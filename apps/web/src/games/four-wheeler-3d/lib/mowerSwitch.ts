/**
 * The pull-behind mower's on/off switch.
 *
 * Hank: "There should be a button that says 'Turn on mower' ... When it's
 * already on, you click 'Turn mower off', and then you aren't mowing anymore."
 *
 * The switch is `activities.mowerOn`. It only means anything while a mower is
 * hitched to the ride you are driving, starts OFF every time one gets hitched,
 * and flips OFF by itself when you unhitch it or hop off.
 */
import type { AdventureProgress } from "./adventureTypes";

export const MOWER_LABELS = { on: "🌱 Turn on mower", off: "🛑 Turn mower off" } as const;
/** Keyboard: J turns the mower on and off. */
export const MOWER_KEY = "KeyJ";

/** The button's words: what pressing it will do. */
export const mowerButtonLabel = (on: boolean) => (on ? MOWER_LABELS.off : MOWER_LABELS.on);

/** Every kind of mower that waits for the switch (just the pull-behind one today). */
export const MOWER_TYPES: readonly string[] = ["mower"];
export const isMower = (type: string | undefined) => !!type && MOWER_TYPES.includes(type);

/** The mower hitched to the ride you are driving, or null. */
export function hitchedMower(a: AdventureProgress, mode: string): string | null {
  if (mode !== "vehicle") return null;
  const ride = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  const id = ride?.hitch;
  return id && isMower(a.fleet[id]?.type) ? id : null;
}

/**
 * Keep the switch honest. `was` is the mower that was hitched last time we
 * looked, `now` the one hitched now: whenever that changes (a new hitch, an
 * unhitch, hopping off) the mower is OFF.
 */
export function mowerSwitch(was: string | null, now: string | null, on: boolean): boolean {
  if (!now) return false;
  return was === now ? on : false;
}

/** Does the mower cut right now? Only switched on, hitched, and moving. */
export const mowerCuts = (hitched: string | null, on: boolean, speed: number) => !!hitched && on && Math.abs(speed) > 0.3;
